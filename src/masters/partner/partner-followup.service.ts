import { EventEmitter2 } from '@nestjs/event-emitter';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Sequelize } from 'sequelize-typescript';
import { Op } from 'sequelize';
import { PartnerFollowUp } from './partner-followup.model';
import { CreatePartnerFollowUpDto } from './dto/create-partner-followup.dto';
import { UpdatePartnerFollowUpDto } from './dto/update-partner-followup.dto';
import { AuditService } from '../../audit/services/audit.service';
import { FollowUpNotificationService } from '../../follow-up-management/services/follow-up-notification.service';
import { User } from '../../users/models/user.model';
import { Role } from '../../rbac/models/role.model';
import {
  transformFollowUpCreator,
  COMPLETED_STATUSES,
} from '../../follow-up-management/utils/follow-up.utils';
import { BusinessTransactionService } from '../../system/services/business-transaction.service';

@Injectable()
export class PartnerFollowUpService {
  constructor(
    @InjectModel(PartnerFollowUp)
    private readonly partnerFollowUpModel: typeof PartnerFollowUp,
    private readonly auditService: AuditService,
    private readonly sequelize: Sequelize,
    private readonly followUpNotificationService: FollowUpNotificationService,
    private readonly businessTransactionService: BusinessTransactionService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  private extractEnquirySyncDetails(dto: Partial<CreatePartnerFollowUpDto>) {
    return {
      closureReason: dto.closureReason,
      closureRemark: dto.closureRemark,
      freightAmount: dto.freightAmount,
      freightCurrency: dto.freightCurrency,
      containerCount: dto.containerCount,
      truckCount: dto.truckCount,
      wagonCount: dto.wagonCount,
      vesselCount: dto.vesselCount,
    };
  }

  private emitFreightConfirmationIfSaved(
    enquiryId: string | number,
    dto: Partial<CreatePartnerFollowUpDto>,
    companyId?: number | null,
  ): void {
    const isConfirmed =
      String(dto.status || '')
        .trim()
        .toUpperCase() === 'CONFIRMED';
    if (isConfirmed && dto.freightAmount != null) {
      this.eventEmitter.emit('freight-confirmation:updated', {
        enquiryId: String(enquiryId),
        companyId: companyId || null,
      });
    }
  }

  private stripEnquiryFreightFields(payload: Record<string, any>): void {
    delete payload.freightAmount;
    delete payload.freightCurrency;
    delete payload.containerCount;
    delete payload.truckCount;
    delete payload.wagonCount;
    delete payload.vesselCount;
  }

  async create(
    dto: CreatePartnerFollowUpDto,
    user: any,
  ): Promise<PartnerFollowUp> {
    return this.sequelize
      .transaction(async (transaction) => {
        const payload: any = { ...dto };
        const enquiryId =
          payload.enquiryId ||
          (payload.entityType === 'enquiry' ? payload.entityId : null);
        delete payload.enquiryId;
        this.stripEnquiryFreightFields(payload);

        if (payload.followupDate)
          payload.followupDate = new Date(payload.followupDate);
        if (payload.nextFollowupDate)
          payload.nextFollowupDate = new Date(payload.nextFollowupDate);

        const workspaceId = user.companyId || null;

        // 1. UPDATE: Mark matching previous active pending reminders as Completed
        await this.partnerFollowUpModel.update(
          { status: 'Completed' },
          {
            where: {
              partnerId: dto.partnerId,
              workspaceId,
              isActive: true,
              entityType: dto.entityType || null,
              entityId: dto.entityId || null,
              nextFollowupDate: { [Op.ne]: null },
              status: { [Op.notIn]: [...COMPLETED_STATUSES, 'Cancelled'] },
            },
            transaction,
          },
        );

        // 2. INSERT: Create new timeline record
        const followUp = await this.partnerFollowUpModel.create(
          {
            ...payload,
            workspaceId,
            createdBy: user.userId,
          },
          { transaction },
        );

        if (enquiryId) {
          this.eventEmitter.emit('enquiry.followup.created', {
            enquiryId: String(enquiryId),
            dto,
            followUp,
            user,
          });
        }

        return followUp;
      })
      .then(async (followUp) => {
        // 3. Post-commit side-effects
        const enquiryId =
          dto.enquiryId || (dto.entityType === 'enquiry' ? dto.entityId : null);
        if (enquiryId && dto.status) {
          await this.businessTransactionService.syncEnquiryStatus(
            enquiryId.toString(),
            dto.status,
            user?.userId,
            this.extractEnquirySyncDetails(dto),
          );
          this.emitFreightConfirmationIfSaved(
            enquiryId,
            dto,
            followUp.workspaceId,
          );
        }

        if (followUp.workspaceId && followUp.createdBy) {
          await this.followUpNotificationService.checkAndSendUserReminders(
            followUp.createdBy,
            followUp.workspaceId,
          );
        }

        return followUp;
      });
  }

  async findAll(
    partnerId: number,
    entityType?: string,
    entityId?: number,
  ): Promise<any[]> {
    const where: any = { partnerId, isActive: true };
    // Omit entityType and entityId filters to unify the conversation history under one partner

    const rows = await this.partnerFollowUpModel.findAll({
      where,
      order: [['createdAt', 'ASC']],
      include: [
        {
          model: User,
          as: 'creator',
          attributes: ['id', 'name', 'avatarUrl'],
          required: false,
          include: [
            {
              model: Role,
              attributes: ['name'],
              through: { attributes: [] },
              required: false,
            },
          ],
        },
      ],
    });

    // Collect quotation IDs to perform efficient batch runtime join
    const quotationIds = rows
      .filter(
        (r) =>
          r.entityId &&
          (r.entityType?.toLowerCase() === 'quotation' ||
            r.communicationType?.toUpperCase() === 'QUOTATION'),
      )
      .map((r) => r.entityId);

    const quotationsMap = new Map<number, any>();
    if (quotationIds.length > 0) {
      const QuotationModel = this.sequelize.models.Quotation;
      const QuotationItemModel = this.sequelize.models.QuotationItem;
      const ProductModel = this.sequelize.models.Product;
      const PartnerModel = this.sequelize.models.Partner;
      const PartnerRoleModel = this.sequelize.models.PartnerRole;
      const PackingTypeModel = this.sequelize.models.PackingType;

      if (QuotationModel && QuotationItemModel && ProductModel) {
        const quotes = await QuotationModel.findAll({
          where: { id: { [Op.in]: quotationIds }, deletedAt: null },
          include: [
            ...(PartnerModel
              ? [
                  {
                    model: PartnerModel,
                    as: 'buyer',
                    attributes: [
                      'id',
                      'entityName',
                      'country',
                      'partnerRoleId',
                    ],
                    include: PartnerRoleModel
                      ? [
                          {
                            model: PartnerRoleModel,
                            attributes: ['id', 'name'],
                          },
                        ]
                      : [],
                  },
                ]
              : []),
            {
              model: QuotationItemModel,
              as: 'items',
              include: [
                {
                  model: ProductModel,
                  attributes: ['id', 'name'],
                },
                ...(PackingTypeModel
                  ? [
                      {
                        model: PackingTypeModel,
                        as: 'packingType',
                        attributes: ['id', 'name'],
                      },
                    ]
                  : []),
              ],
            },
          ],
        });
        quotes.forEach((q: any) => quotationsMap.set(q.id, q.toJSON()));
      }
    }

    return rows.map((row) => {
      const item = transformFollowUpCreator(row);
      if (
        item.entityId &&
        (item.entityType?.toLowerCase() === 'quotation' ||
          item.communicationType?.toUpperCase() === 'QUOTATION')
      ) {
        item.quotation = quotationsMap.get(item.entityId) || null;
      }
      return item;
    });
  }

  async findOne(id: number): Promise<PartnerFollowUp> {
    const followUp = await this.partnerFollowUpModel.findOne({
      where: { id, isActive: true },
    });
    if (!followUp) throw new NotFoundException('Follow-up not found');
    return followUp;
  }

  async update(
    id: number,
    dto: UpdatePartnerFollowUpDto,
    user: any,
  ): Promise<PartnerFollowUp> {
    const followUp = await this.findOne(id);

    const payload: any = { ...dto };
    const enquiryId =
      payload.enquiryId ||
      (payload.entityType === 'enquiry' ? payload.entityId : null);
    delete payload.enquiryId;
    this.stripEnquiryFreightFields(payload);

    if (payload.followupDate)
      payload.followupDate = new Date(payload.followupDate);
    if (payload.nextFollowupDate)
      payload.nextFollowupDate = new Date(payload.nextFollowupDate);

    await followUp.update(payload);

    if (enquiryId && dto.status) {
      await this.businessTransactionService.syncEnquiryStatus(
        enquiryId,
        dto.status,
        user?.userId,
        this.extractEnquirySyncDetails(dto),
      );
      this.emitFreightConfirmationIfSaved(
        enquiryId,
        dto,
        followUp.workspaceId,
      );
    }

    if (followUp.workspaceId && followUp.createdBy) {
      // Delete any existing notification for this follow-up so it gets recreated with fresh details
      await this.followUpNotificationService.deleteNotificationForFollowUp(
        followUp.id,
      );
      await this.followUpNotificationService.checkAndSendUserReminders(
        followUp.createdBy,
        followUp.workspaceId,
      );
    }

    return followUp;
  }

  async remove(id: number, user: any): Promise<void> {
    const followUp = await this.findOne(id);
    await followUp.update({ isActive: false });
  }
}
