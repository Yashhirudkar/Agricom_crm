import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Sequelize } from 'sequelize-typescript';
import { Partner } from './partner.model';
import { PartnerDnbReport } from './partner-dnb-report.model';
import {
  CreatePartnerDnbReportDto,
  UpdatePartnerDnbReportDto,
} from './dto/create-partner-dnb-report.dto';
import * as path from 'path';
import * as fs from 'fs';

export const DNB_REPORT_UPLOAD_DIR = './storage/dnb-reports';

const OPTIONAL_DNB_COLUMNS = [
  'risk_factor',
  'credit_limit',
  'failure_score',
  'paydex',
  'dnb_rating',
];

@Injectable()
export class PartnerDnbReportService implements OnModuleInit {
  private readonly logger = new Logger(PartnerDnbReportService.name);

  constructor(
    @InjectModel(Partner)
    private readonly partnerModel: typeof Partner,
    @InjectModel(PartnerDnbReport)
    private readonly dnbReportModel: typeof PartnerDnbReport,
    private readonly sequelize: Sequelize,
  ) {}

  private cleanupUploadedFile(file?: Express.Multer.File): void {
    if (file && file.path && fs.existsSync(file.path)) {
      try {
        fs.unlinkSync(file.path);
      } catch {
        // ignore cleanup failure
      }
    }
  }

  private assertValidReportDate(
    reportDateStr: string,
    file?: Express.Multer.File,
  ): void {
    const reportDate = new Date(reportDateStr);
    const today = new Date();
    today.setHours(23, 59, 59, 999);
    if (Number.isNaN(reportDate.getTime()) || reportDate > today) {
      this.cleanupUploadedFile(file);
      throw new BadRequestException(
        Number.isNaN(reportDate.getTime())
          ? 'Invalid Report Date'
          : 'Report Date cannot be a future date',
      );
    }
  }

  async onModuleInit(): Promise<void> {
    try {
      const [rows] = (await this.sequelize.query(
        `SELECT column_name
         FROM information_schema.columns
         WHERE table_schema = current_schema()
           AND table_name = 'partner_dnb_reports'
           AND column_name = ANY($1::text[])
           AND is_nullable = 'NO'`,
        { bind: [OPTIONAL_DNB_COLUMNS] },
      )) as [Array<{ column_name: string }>, unknown];

      if (Array.isArray(rows) && rows.length > 0) {
        const alters = rows
          .map((r) => `ALTER COLUMN "${r.column_name}" DROP NOT NULL`)
          .join(', ');
        await this.sequelize.query(
          `ALTER TABLE "partner_dnb_reports" ${alters};`,
        );
      }

      await this.sequelize.query(
        `ALTER TABLE "partner_dnb_reports" ADD COLUMN IF NOT EXISTS "extracted_data" JSONB NULL;`,
      );
    } catch (err) {
      this.logger.warn(
        `Skipped partner_dnb_reports schema sync check: ${
          err instanceof Error ? err.message : 'unknown error'
        }`,
      );
    }
  }

  async getReportsByPartner(partnerId: number): Promise<PartnerDnbReport[]> {
    const partner = await this.partnerModel.findOne({
      where: { id: partnerId },
    });
    if (!partner) {
      throw new NotFoundException('Partner not found');
    }

    return await this.dnbReportModel.findAll({
      where: { partnerId },
      include: [
        {
          model: Partner,
          attributes: [
            'id',
            'yearOfEstablishment',
            'entityName',
            'annualTurnover',
          ],
        },
      ],
      order: [['createdAt', 'DESC']],
    });
  }

  async createReport(
    partnerId: number,
    dto: CreatePartnerDnbReportDto,
    file: Express.Multer.File,
    user: any,
  ): Promise<PartnerDnbReport> {
    const partner = await this.partnerModel.findOne({
      where: { id: partnerId },
    });
    if (!partner) {
      this.cleanupUploadedFile(file);
      throw new NotFoundException('Partner not found');
    }

    if (!file) {
      throw new BadRequestException(
        'Report file upload is required (.pdf, .jpg, .jpeg, .png, .webp)',
      );
    }

    const effectiveReportDate =
      dto.reportDate || new Date().toISOString().split('T')[0];

    // Validate Report Date <= current date
    this.assertValidReportDate(effectiveReportDate, file);

    try {
      return await this.sequelize.transaction(async (transaction) => {
        // Mark previous reports as not latest
        await this.dnbReportModel.update(
          { isLatest: false },
          {
            where: { partnerId, isLatest: true },
            transaction,
          },
        );

        // Create new report with isLatest = true
        if (dto.annualTurnover !== undefined && dto.annualTurnover !== null) {
          await partner.update(
            { annualTurnover: Number(dto.annualTurnover) },
            { transaction },
          );
        }

        const newReport = await this.dnbReportModel.create(
          {
            partnerId,
            reportDate: effectiveReportDate,
            reportFile: file.filename,
            originalFileName: file.originalname,
            mimeType: file.mimetype,
            fileSize: file.size,
            riskFactor: dto.riskFactor ?? null,
            creditLimit:
              dto.creditLimit !== undefined && dto.creditLimit !== null
                ? Number(dto.creditLimit)
                : null,
            failureScore: dto.failureScore ?? null,
            paydex:
              dto.paydex !== undefined && dto.paydex !== null
                ? Number(dto.paydex)
                : null,
            dnbRating: dto.dnbRating ? dto.dnbRating.trim().toUpperCase() : null,
            source: dto.source || 'MANUAL',
            extractedData: dto.extractedData ?? null,
            isLatest: true,
            createdBy: user?.id || user?.userId || null,
          } as any,
          { transaction },
        );

        return newReport;
      });
    } catch (err) {
      this.cleanupUploadedFile(file);
      throw err;
    }
  }

  async updateReport(
    reportId: number,
    dto: UpdatePartnerDnbReportDto,
    file?: Express.Multer.File,
    _user?: any,
  ): Promise<PartnerDnbReport> {
    const record = await this.dnbReportModel.findByPk(reportId, {
      include: [{ model: Partner }],
    });
    if (!record) {
      this.cleanupUploadedFile(file);
      throw new NotFoundException('D&B report record not found');
    }

    if (dto.reportDate) {
      this.assertValidReportDate(dto.reportDate, file);
    }

    const previousReportFile = record.reportFile;

    try {
      const updated = await this.sequelize.transaction(async (transaction) => {
        if (
          dto.annualTurnover !== undefined &&
          record.isLatest &&
          record.partner
        ) {
          await record.partner.update(
            {
              annualTurnover:
                dto.annualTurnover !== null ? Number(dto.annualTurnover) : null,
            },
            { transaction },
          );
        }

        const updatePayload: Record<string, any> = {};
        if (dto.reportDate) {
          updatePayload.reportDate = dto.reportDate;
        }
        if (dto.riskFactor !== undefined) {
          updatePayload.riskFactor = dto.riskFactor ?? null;
        }
        if (dto.creditLimit !== undefined) {
          updatePayload.creditLimit =
            dto.creditLimit !== null ? Number(dto.creditLimit) : null;
        }
        if (dto.failureScore !== undefined) {
          updatePayload.failureScore = dto.failureScore ?? null;
        }
        if (dto.paydex !== undefined) {
          updatePayload.paydex =
            dto.paydex !== null ? Number(dto.paydex) : null;
        }
        if (dto.dnbRating !== undefined) {
          updatePayload.dnbRating = dto.dnbRating
            ? dto.dnbRating.trim().toUpperCase()
            : null;
        }
        if (dto.extractedData !== undefined) {
          updatePayload.extractedData = dto.extractedData ?? null;
        }
        if (file) {
          updatePayload.reportFile = file.filename;
          updatePayload.originalFileName = file.originalname;
          updatePayload.mimeType = file.mimetype;
          updatePayload.fileSize = file.size;
        }

        await record.update(updatePayload, { transaction });
        return record;
      });

      if (file && previousReportFile && previousReportFile !== file.filename) {
        const oldPath = path.join(
          process.cwd(),
          DNB_REPORT_UPLOAD_DIR,
          previousReportFile,
        );
        if (fs.existsSync(oldPath)) {
          try {
            fs.unlinkSync(oldPath);
          } catch {
            // ignore old file cleanup failure
          }
        }
      }

      return updated;
    } catch (err) {
      this.cleanupUploadedFile(file);
      throw err;
    }
  }

  async getReportRecord(
    reportId: number,
  ): Promise<{ record: PartnerDnbReport; filePath: string }> {
    const record = await this.dnbReportModel.findByPk(reportId);
    if (!record) {
      throw new NotFoundException('D&B report record not found');
    }

    const filePath = path.join(
      process.cwd(),
      DNB_REPORT_UPLOAD_DIR,
      record.reportFile,
    );
    if (!fs.existsSync(filePath)) {
      throw new NotFoundException('Report file not found on disk');
    }

    return { record, filePath };
  }
}
