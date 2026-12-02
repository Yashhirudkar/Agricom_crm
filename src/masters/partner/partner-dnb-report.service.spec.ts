import 'reflect-metadata';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/sequelize';
import { Sequelize } from 'sequelize-typescript';
import { PartnerDnbReportService } from './partner-dnb-report.service';
import { Partner } from './partner.model';
import { PartnerDnbReport } from './partner-dnb-report.model';
import {
  CreatePartnerDnbReportDto,
  UpdatePartnerDnbReportDto,
} from './dto/create-partner-dnb-report.dto';

describe('PartnerDnbReportService & CreatePartnerDnbReportDto', () => {
  let service: PartnerDnbReportService;
  let mockPartnerModel: any;
  let mockDnbReportModel: any;
  let mockSequelize: any;
  const validationPipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: false,
    transform: true,
  });

  const createMockFile = (
    overrides: Partial<Express.Multer.File> = {},
  ): Express.Multer.File =>
    ({
      fieldname: 'file',
      originalname: 'pasted-dnb-screenshot.png',
      encoding: '7bit',
      mimetype: 'image/png',
      size: 12345,
      destination: './storage/dnb-reports',
      filename: 'dnb_1_uuid.png',
      path: '',
      buffer: Buffer.from(''),
      stream: null as any,
      ...overrides,
    }) as Express.Multer.File;

  beforeEach(async () => {
    mockPartnerModel = {
      findOne: jest.fn(),
    };
    mockDnbReportModel = {
      findAll: jest.fn(),
      update: jest.fn().mockResolvedValue([0]),
      create: jest.fn().mockImplementation((data) =>
        Promise.resolve({ id: 101, ...data }),
      ),
      findByPk: jest.fn(),
    };
    mockSequelize = {
      query: jest.fn().mockResolvedValue([[], undefined]),
      transaction: jest.fn().mockImplementation(async (cb) => cb({})),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PartnerDnbReportService,
        { provide: getModelToken(Partner), useValue: mockPartnerModel },
        {
          provide: getModelToken(PartnerDnbReport),
          useValue: mockDnbReportModel,
        },
        { provide: Sequelize, useValue: mockSequelize },
      ],
    }).compile();

    service = module.get<PartnerDnbReportService>(PartnerDnbReportService);
  });

  describe('CreatePartnerDnbReportDto ValidationPipe', () => {
    const transformDto = (body: Record<string, any>) =>
      validationPipe.transform(body, {
        type: 'body',
        metatype: CreatePartnerDnbReportDto,
      });

    it('accepts empty payload and empty strings when only a D&B screenshot is uploaded', async () => {
      const dto = await transformDto({
        reportDate: '',
        riskFactor: '',
        creditLimit: '',
        failureScore: '',
        paydex: '',
        dnbRating: '',
        annualTurnover: '',
        source: 'IMPORT',
      });

      expect(dto.reportDate).toBeNull();
      expect(dto.riskFactor).toBeNull();
      expect(dto.creditLimit).toBeNull();
      expect(dto.failureScore).toBeNull();
      expect(dto.paydex).toBeNull();
      expect(dto.dnbRating).toBeNull();
      expect(dto.annualTurnover).toBeNull();
      expect(dto.source).toBe('IMPORT');
    });

    it('parses JSON extractedData string and rejects malformed extractedData', async () => {
      const dto = await validationPipe.transform(
        {
          extractedData: JSON.stringify({
            companyInfo: { dunsNumber: { value: '36-725-7040', confidence: 98 } },
          }),
        },
        { type: 'body', metatype: UpdatePartnerDnbReportDto },
      );
      expect(dto.extractedData).toEqual({
        companyInfo: { dunsNumber: { value: '36-725-7040', confidence: 98 } },
      });

      await expect(
        validationPipe.transform(
          { extractedData: '{bad-json' },
          { type: 'body', metatype: UpdatePartnerDnbReportDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('accepts partial OCR payload (reportDate + annualTurnover only)', async () => {
      const dto = await transformDto({
        reportDate: '2025-12-31',
        annualTurnover: '2839662929.47',
        source: 'IMPORT',
      });

      expect(dto.reportDate).toBe('2025-12-31');
      expect(dto.annualTurnover).toBe(2839662929.47);
      expect(dto.dnbRating).toBeUndefined();
      expect(dto.creditLimit).toBeUndefined();
      expect(dto.paydex).toBeUndefined();
      expect(dto.failureScore).toBeUndefined();
    });

    it('rejects out-of-range PAYDEX or negative credit limit when provided', async () => {
      await expect(transformDto({ paydex: '105' })).rejects.toThrow(
        BadRequestException,
      );
      await expect(transformDto({ creditLimit: '-50' })).rejects.toThrow(
        BadRequestException,
      );
      await expect(transformDto({ riskFactor: 'INVALID' })).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('PartnerDnbReportService.createReport', () => {
    it('saves a D&B screenshot even when rating, credit limit, paydex, failure score, and risk factor are omitted', async () => {
      const partnerUpdate = jest.fn().mockResolvedValue(true);
      mockPartnerModel.findOne.mockResolvedValue({
        id: 1,
        update: partnerUpdate,
      });

      const file = createMockFile();
      const todayIso = new Date().toISOString().split('T')[0];

      const result = await service.createReport(
        1,
        { source: 'IMPORT' },
        file,
        { id: 7 },
      );

      expect(mockDnbReportModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          partnerId: 1,
          reportDate: todayIso,
          reportFile: 'dnb_1_uuid.png',
          originalFileName: 'pasted-dnb-screenshot.png',
          riskFactor: null,
          creditLimit: null,
          failureScore: null,
          paydex: null,
          dnbRating: null,
          source: 'IMPORT',
          isLatest: true,
        }),
        expect.any(Object),
      );
      expect(partnerUpdate).not.toHaveBeenCalled();
      expect(result.id).toBe(101);
    });

    it('saves partial OCR fields (reportDate + annualTurnover) and updates partner turnover', async () => {
      const partnerUpdate = jest.fn().mockResolvedValue(true);
      mockPartnerModel.findOne.mockResolvedValue({
        id: 2,
        update: partnerUpdate,
      });

      const file = createMockFile({ originalname: 'dnb-ss.webp', mimetype: 'image/webp' });

      await service.createReport(
        2,
        {
          reportDate: '2025-12-31',
          annualTurnover: 2839662929.47,
          source: 'IMPORT',
        },
        file,
        { id: 9 },
      );

      expect(partnerUpdate).toHaveBeenCalledWith(
        { annualTurnover: 2839662929.47 },
        expect.any(Object),
      );
      expect(mockDnbReportModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          partnerId: 2,
          reportDate: '2025-12-31',
          riskFactor: null,
          creditLimit: null,
          failureScore: null,
          paydex: null,
          dnbRating: null,
          source: 'IMPORT',
        }),
        expect.any(Object),
      );
    });

    it('rejects future reportDate', async () => {
      mockPartnerModel.findOne.mockResolvedValue({ id: 3, update: jest.fn() });
      const future = new Date(Date.now() + 7 * 86400000)
        .toISOString()
        .split('T')[0];

      await expect(
        service.createReport(3, { reportDate: future }, createMockFile(), { id: 1 }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('PartnerDnbReportService.updateReport', () => {
    it('updates saved report fields and extractedData without requiring a new file', async () => {
      const partnerUpdate = jest.fn().mockResolvedValue(true);
      const recordUpdate = jest.fn().mockResolvedValue(true);
      const existingRecord = {
        id: 55,
        partnerId: 2,
        isLatest: true,
        reportFile: 'dnb_2_old.png',
        partner: { id: 2, update: partnerUpdate },
        update: recordUpdate,
      };
      mockDnbReportModel.findByPk.mockResolvedValue(existingRecord);

      const extractedData = {
        companyInfo: { companyName: { value: 'KAMPOL SP. Z O.O.', confidence: 100 } },
      };

      const res = await service.updateReport(
        55,
        {
          dnbRating: 'ee1',
          creditLimit: 500000,
          paydex: 85,
          failureScore: '82',
          riskFactor: 'LOW',
          annualTurnover: 3000000,
          extractedData,
        },
        undefined,
        { id: 1 },
      );

      expect(partnerUpdate).toHaveBeenCalledWith(
        { annualTurnover: 3000000 },
        expect.any(Object),
      );
      expect(recordUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          dnbRating: 'EE1',
          creditLimit: 500000,
          paydex: 85,
          failureScore: '82',
          riskFactor: 'LOW',
          extractedData,
        }),
        expect.any(Object),
      );
      expect(res).toBe(existingRecord);
    });

    it('clears nullable fields when explicit null is sent on update', async () => {
      const recordUpdate = jest.fn().mockResolvedValue(true);
      mockDnbReportModel.findByPk.mockResolvedValue({
        id: 56,
        partnerId: 2,
        isLatest: false,
        reportFile: 'dnb_2_old.png',
        partner: null,
        update: recordUpdate,
      });

      await service.updateReport(56, {
        dnbRating: null,
        creditLimit: null,
        paydex: null,
        failureScore: null,
        riskFactor: null,
      });

      expect(recordUpdate).toHaveBeenCalledWith(
        {
          dnbRating: null,
          creditLimit: null,
          paydex: null,
          failureScore: null,
          riskFactor: null,
        },
        expect.any(Object),
      );
    });
  });
});
