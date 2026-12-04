import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Sequelize } from 'sequelize-typescript';
import { Op, Order, QueryTypes } from 'sequelize';
import { Enquiry } from './models/enquiry.model';
import { TransportDetail } from './models/transport-detail.model';
import { EnquiryDestination } from './models/enquiry-destination.model';
import {
  EnquiryDestinationField,
  resolveEnquiryDestination,
} from './utils/enquiry-destination.util';
import { isFreightRequiredForIncoterm } from '../masters/shipment-type/utils/incoterm-freight.util';
import { LogisticsService } from '../logistics/services/logistics.service';
import { CreateEnquiryDto } from './dto/create-enquiry.dto';
import { UpdateEnquiryDto } from './dto/update-enquiry.dto';
import { QueryEnquiryDto } from './dto/query-enquiry.dto';
import { PartnerRole } from '../masters/partner-role/partner-role.model';
import { Partner } from '../masters/partner/partner.model';
import { Product } from '../masters/product/product.model';
import { PackingType } from '../masters/bag-specs/models/packing-type.model';
import { User } from '../users/models/user.model';
import { buildPagination } from '../masters/common/pagination.helper';
import { buildSearchQuery } from '../masters/common/search.helper';
import { buildPaginatedResponse } from '../masters/common/response.helper';
import { AuditService } from '../audit/services/audit.service';
import { EnquiryShipmentMode, EnquiryStatus } from './enquiry.constants';
import { NotificationDispatchService } from '../notifications/services/notification-dispatch.service';
import {
  NotificationChannel,
  NotificationTemplate,
  NotificationRecipient,
} from '../notifications/notification.types';
import { NotificationsGateway } from '../notifications/gateways/notifications.gateway';
import {
  NotificationsService,
  NotificationType,
} from '../notifications/services/notifications.service';
import { RbacService } from '../rbac/services/rbac.service';
import { WhatsAppTemplates } from '../notifications/whatsapp/whatsapp.templates';
import { BusinessTransaction } from '../system/models/business-transaction.model';
import { BusinessTransactionService } from '../system/services/business-transaction.service';
import { EnquiryActivityService } from './services/enquiry-activity.service';
import {
  isBusinessReferenceSearch,
  resolveBusinessTransactionId,
} from '../system/utils/business-reference-query.util';

const INCLUDE_RELATIONS = [
  {
    model: PartnerRole,
    as: 'partnerRole',
    attributes: ['id', 'name'],
    required: false,
  },
  {
    model: Partner,
    as: 'partner',
    attributes: ['id', 'entityName'],
    required: false,
  },
  {
    model: PartnerRole,
    as: 'brokerRole',
    attributes: ['id', 'name'],
    required: false,
  },
  {
    model: Partner,
    as: 'broker',
    attributes: ['id', 'entityName'],
    required: false,
  },
  {
    model: Product,
    as: 'product',
    attributes: ['id', 'name'],
    required: false,
  },
  {
    model: PackingType,
    as: 'packingType',
    attributes: ['id', 'name'],
    required: false,
  },
  {
    model: User,
    as: 'closedByUser',
    attributes: ['id', 'name', 'email'],
    required: false,
  },
  {
    model: User,
    as: 'creator',
    attributes: ['id', 'name', 'email'],
    required: false,
  },
  {
    model: BusinessTransaction,
    as: 'businessTransaction',
    attributes: ['id', 'businessReference'],
    required: false,
  },
  {
    model: TransportDetail,
    as: 'transportDetails',
    required: false,
  },
];

const ENQUIRY_DESTINATION_FIELDS: EnquiryDestinationField[] = [
  'destinationCountry',
  'destinationState',
  'destinationCity',
  'destinationPlace',
  'destinationPort',
  'podPort',
  'destinationZipCode',
];

function getTransportDestinationSignature(details: any): string {
  if (!Array.isArray(details)) return '[]';
  return JSON.stringify(
    details
      .map((detail) => ({
        sequence: Number(detail.sequence ?? 1),
        destination: String(detail.destination || '').trim(),
        destinationCountry: String(detail.destinationCountry || '').trim(),
        destinationCity: String(detail.destinationCity || '').trim(),
        destinationPlace: String(detail.destinationPlace || '').trim(),
        destinationZipCode: String(detail.destinationZipCode || '').trim(),
      }))
      .sort((a, b) => a.sequence - b.sequence),
  );
}

function getDestinationCountry(item: any): string {
  const explicitCountry = String(item?.destinationCountry || '').trim();
  if (explicitCountry) return explicitCountry;

  const destination = String(item?.destination || '').trim();
  const beforeZip = destination.split(' - ')[0]?.trim();
  const chunks = beforeZip
    .split(',')
    .map((chunk) => chunk.trim())
    .filter(Boolean);
  return chunks.length >= 2 ? chunks[chunks.length - 1] : '';
}

function requiresPodForShipment(incoterm: any): boolean {
  const shipmentType = String(incoterm || '').trim().toUpperCase();
  return shipmentType === 'FCL' || shipmentType === 'VESSEL';
}

function parseLegacyDestination(destination: any): {
  destinationCountry: string | null;
  destinationCity: string | null;
  destinationPlace: string | null;
  destinationZipCode: string | null;
} {
  const raw = String(destination || '').trim();
  if (!raw) {
    return {
      destinationCountry: null,
      destinationCity: null,
      destinationPlace: null,
      destinationZipCode: null,
    };
  }

  const [locationPart, zipPart] = raw.split(/\s+-\s+/);
  const chunks = locationPart
    .split(',')
    .map((chunk) => chunk.trim())
    .filter(Boolean);

  if (chunks.length >= 3) {
    return {
      destinationPlace: chunks[0],
      destinationCity: chunks[1],
      destinationCountry: chunks.slice(2).join(', '),
      destinationZipCode: zipPart?.trim() || null,
    };
  }
  if (chunks.length === 2) {
    return {
      destinationPlace: null,
      destinationCity: chunks[0],
      destinationCountry: chunks[1],
      destinationZipCode: zipPart?.trim() || null,
    };
  }
  return {
    destinationPlace: chunks[0] || null,
    destinationCity: null,
    destinationCountry: null,
    destinationZipCode: zipPart?.trim() || null,
  };
}

@Injectable()
export class EnquiriesService {
  private readonly logger = new Logger(EnquiriesService.name);

  constructor(
    @InjectModel(Enquiry)
    private readonly enquiryModel: typeof Enquiry,
    @InjectModel(TransportDetail)
    private readonly transportDetailModel: typeof TransportDetail,
    @InjectModel(EnquiryDestination)
    private readonly enquiryDestinationModel: typeof EnquiryDestination,
    @InjectModel(PartnerRole)
    private readonly partnerRoleModel: typeof PartnerRole,
    @InjectModel(Partner)
    private readonly partnerModel: typeof Partner,
    @InjectModel(Product)
    private readonly productModel: typeof Product,
    @InjectModel(PackingType)
    private readonly packingTypeModel: typeof PackingType,
    private sequelize: Sequelize,
    private readonly auditService: AuditService,
    private readonly notificationDispatchService: NotificationDispatchService,
    private readonly notificationsGateway: NotificationsGateway,
    private readonly notificationsService: NotificationsService,
    private readonly rbacService: RbacService,
    private readonly businessTransactionService: BusinessTransactionService,
    private readonly enquiryActivityService: EnquiryActivityService,
    @Inject(forwardRef(() => LogisticsService))
    private readonly logisticsService: LogisticsService,
  ) {}

  private async generateEnquiryNumber(transaction?: any): Promise<string> {
    await this.sequelize.query(
      `CREATE SEQUENCE IF NOT EXISTS enquiries_no_seq START 1;`,
      { transaction },
    );
    const result = await this.sequelize.query(
      `SELECT nextval('enquiries_no_seq')`,
      { type: QueryTypes.SELECT, transaction },
    );

    const nextNumber = parseInt((result[0] as any).nextval, 10);
    return `ENQ-${String(nextNumber).padStart(6, '0')}`;
  }

  private async validateForeignKeys(
    companyId: number,
    partnerRoleId?: number,
    partnerId?: number,
    productId?: number,
    packingTypeId?: number,
    brokerRoleId?: number,
    brokerId?: number,
  ) {
    if (partnerRoleId) {
      const role = await this.partnerRoleModel.findOne({
        where: { id: partnerRoleId, isActive: true, companyId },
      });
      if (!role)
        throw new BadRequestException('Partner Role not found or inactive');
    }
    if (partnerId) {
      const partner = await this.partnerModel.findOne({
        where: { id: partnerId, isActive: true, companyId },
      });
      if (!partner)
        throw new BadRequestException('Partner not found or inactive');
    }
    if (productId) {
      const product = await this.productModel.findOne({
        where: { id: productId, isActive: true, companyId },
      });
      if (!product)
        throw new BadRequestException('Product not found or inactive');
    }
    if (packingTypeId) {
      const packing = await this.packingTypeModel.findOne({
        where: { id: packingTypeId, isActive: true, companyId },
      });
      if (!packing)
        throw new BadRequestException('Packing Type not found or inactive');
    }
    if (brokerRoleId) {
      const role = await this.partnerRoleModel.findOne({
        where: { id: brokerRoleId, isActive: true, companyId },
      });
      if (!role)
        throw new BadRequestException(
          'Broker Partner Role not found or inactive',
        );
    }
    if (brokerId) {
      const broker = await this.partnerModel.findOne({
        where: { id: brokerId, isActive: true, companyId },
      });
      if (!broker)
        throw new BadRequestException('Broker Partner not found or inactive');
    }
  }

  private normalizeLogisticsPayload(dto: any): any {
    const payload = { ...dto };

    // Sync destinationPort and podPort
    if (payload.destinationPort !== undefined) {
      payload.podPort = payload.destinationPort || null;
    } else if (payload.podPort !== undefined) {
      payload.destinationPort = payload.podPort || null;
    }

    if (payload.shipmentMode) {
      const mode = payload.shipmentMode;
      if (mode === EnquiryShipmentMode.SHIP) {
        // Clear land state, city, zip, and station fields (Country fields are allowed/required)
        payload.originState = null;
        payload.originCity = null;
        payload.originZipCode = null;
        payload.originStationCode = null;
        payload.destinationState = null;
        payload.destinationCity = null;
        payload.destinationZipCode = null;
        payload.destinationStationCode = null;
      } else if (mode === EnquiryShipmentMode.ROAD) {
        // Clear port and railway station fields
        payload.originPort = null;
        payload.destinationPort = null;
        payload.podPort = null;
        payload.originStationCode = null;
        payload.destinationStationCode = null;
      } else if (mode === EnquiryShipmentMode.RAIL) {
        // Clear port and zip code fields
        payload.originPort = null;
        payload.destinationPort = null;
        payload.podPort = null;
        payload.originZipCode = null;
        payload.destinationZipCode = null;
      }
    }

    // Limit currency to upper case ISO code
    if (payload.bidCurrency) {
      payload.bidCurrency = payload.bidCurrency.trim().toUpperCase();
    }
    if (payload.freightCurrency) {
      payload.freightCurrency = payload.freightCurrency.trim().toUpperCase();
    }

    if (
      payload.offer_amount !== undefined &&
      payload.offerAmount === undefined
    ) {
      payload.offerAmount = payload.offer_amount;
    }
    if (
      payload.bid_amount !== undefined &&
      payload.buyingInterest === undefined
    ) {
      payload.buyingInterest = payload.bid_amount;
    }
    if (
      payload.bidAmount !== undefined &&
      payload.buyingInterest === undefined
    ) {
      payload.buyingInterest = payload.bidAmount;
    }

    return payload;
  }

  private validateCommercials(data: any): void {
    // Bid validation
    const bidAmount =
      data.buyingInterest !== undefined ? data.buyingInterest : data.bidAmount;
    if (bidAmount !== undefined && bidAmount !== null && bidAmount !== '') {
      if (Number(bidAmount) < 0) {
        throw new BadRequestException(
          'Bid Amount must be greater than or equal to 0',
        );
      }
      if (!data.bidCurrency || !data.bidCurrency.trim()) {
        throw new BadRequestException(
          'Currency is required when Bid Amount is entered',
        );
      }
    }

    // Offer validation
    const offerAmount =
      data.offerAmount !== undefined ? data.offerAmount : data.offer_amount;
    if (
      offerAmount !== undefined &&
      offerAmount !== null &&
      offerAmount !== ''
    ) {
      const num = Number(offerAmount);
      const str = String(offerAmount).trim();
      if (
        isNaN(num) ||
        !Number.isInteger(num) ||
        str.includes('.') ||
        !/^\d+$/.test(str.replace(/^0+/, '') || '0')
      ) {
        throw new BadRequestException(
          'Offer must be a whole number (integer) without decimals',
        );
      }
      if (num < 0) {
        throw new BadRequestException(
          'Offer must be greater than or equal to 0',
        );
      }
      if (!data.bidCurrency || !data.bidCurrency.trim()) {
        throw new BadRequestException(
          'Currency is required when Offer is entered',
        );
      }
    }
  }

  private validateLogistics(data: any): void {
    if (data.shipmentMode) {
      const mode = data.shipmentMode;
      if (mode === EnquiryShipmentMode.SHIP) {
        if (!data.originCountryId || !data.originCountryId.trim()) {
          throw new BadRequestException(
            'Origin Country is required for Ship mode',
          );
        }
        if (!data.originPort || !data.originPort.trim()) {
          throw new BadRequestException(
            'Origin Port is required for Ship mode',
          );
        }
        if (!data.destinationCountry || !data.destinationCountry.trim()) {
          throw new BadRequestException(
            'Destination Country is required for Ship mode',
          );
        }
        if (!data.destinationPort || !data.destinationPort.trim()) {
          throw new BadRequestException(
            'Destination Port is required for Ship mode',
          );
        }
        // Enforce mutually exclusive land state and city fields
        if (
          data.originState ||
          data.originCity ||
          data.destinationState ||
          data.destinationCity
        ) {
          throw new BadRequestException(
            'States and Cities are not allowed for Ship mode',
          );
        }
      } else if (
        mode === EnquiryShipmentMode.ROAD ||
        mode === EnquiryShipmentMode.RAIL
      ) {
        if (!data.originCountryId || !data.originCountryId.trim()) {
          throw new BadRequestException(
            `Origin Country is required for ${mode} mode`,
          );
        }
        if (!data.originState || !data.originState.trim()) {
          throw new BadRequestException(
            `Origin State is required for ${mode} mode`,
          );
        }
        if (!data.originCity || !data.originCity.trim()) {
          throw new BadRequestException(
            `Origin City is required for ${mode} mode`,
          );
        }
        if (!data.destinationCountry || !data.destinationCountry.trim()) {
          throw new BadRequestException(
            `Destination Country is required for ${mode} mode`,
          );
        }
        if (!data.destinationState || !data.destinationState.trim()) {
          throw new BadRequestException(
            `Destination State is required for ${mode} mode`,
          );
        }
        if (!data.destinationCity || !data.destinationCity.trim()) {
          throw new BadRequestException(
            `Destination City is required for ${mode} mode`,
          );
        }
        // Enforce mutually exclusive port fields
        if (data.originPort || data.destinationPort || data.podPort) {
          throw new BadRequestException(
            `Ports are not allowed for ${mode} mode`,
          );
        }
      } else {
        throw new BadRequestException(`Invalid shipment mode: ${mode}`);
      }
    }

    // Bid validation
    const bidAmount = data.buyingInterest;
    if (bidAmount !== undefined && bidAmount !== null && bidAmount !== '') {
      if (Number(bidAmount) < 0) {
        throw new BadRequestException(
          'Bid Amount must be greater than or equal to 0',
        );
      }
      if (!data.bidCurrency || !data.bidCurrency.trim()) {
        throw new BadRequestException(
          'Currency is required when Bid Amount is entered',
        );
      }
    }
  }

  async create(dto: CreateEnquiryDto, user: any): Promise<Enquiry> {
    const companyId: number = user?.companyId;
    await this.validateForeignKeys(
      companyId,
      dto.partnerRoleId,
      dto.partnerId,
      dto.productId,
      dto.packingTypeId,
      dto.brokerRoleId,
      dto.brokerId,
    );

    const normalized = this.normalizeLogisticsPayload(dto);
    this.validateCommercials(normalized);
    // this.validateLogistics(normalized); // Temporarily disabled — Logistics & Locations section hidden from UI

    if (dto.transportDetails && Array.isArray(dto.transportDetails)) {
      for (const [idx, item] of dto.transportDetails.entries()) {
        if (
          !item.origin?.trim() ||
          !item.incoterm?.trim() ||
          !item.destination?.trim()
        ) {
          throw new BadRequestException(
            `Transport Details row ${idx + 1} must contain Place of Loading (POL), Incoterm, and Destination.`,
          );
        }
        if (!item.destinationCountry?.trim()) {
          throw new BadRequestException(
            `Transport Details row ${idx + 1} requires Destination Country.`,
          );
        }
        if (
          requiresPodForShipment(item.incoterm) &&
          !item.destinationPlace?.trim()
        ) {
          throw new BadRequestException(
            `Transport Details row ${idx + 1} requires POD for FCL or Vessel shipment.`,
          );
        }
      }
    }

    // Pre-fetch relation names outside the transaction to keep it short
    const [partner, broker, partnerRoleName, product, packingType, creator] =
      await Promise.all([
        normalized.partnerId
          ? this.partnerModel.findByPk(normalized.partnerId, {
              attributes: ['id', 'entityName', 'annualTurnover'],
            })
          : Promise.resolve(null),
        normalized.brokerId
          ? this.partnerModel.findByPk(normalized.brokerId, {
              attributes: ['id', 'entityName'],
            })
          : Promise.resolve(null),
        normalized.partnerRoleId
          ? this.partnerRoleModel
              .findByPk(normalized.partnerRoleId, {
                attributes: ['id', 'name'],
              })
              .then((r: any) => r?.name || null)
          : Promise.resolve(null),
        normalized.productId
          ? this.productModel.findByPk(normalized.productId, {
              attributes: ['id', 'name'],
            })
          : Promise.resolve(null),
        normalized.packingTypeId
          ? this.packingTypeModel.findByPk(normalized.packingTypeId, {
              attributes: ['id', 'name'],
            })
          : Promise.resolve(null),
        user?.userId
          ? this.sequelize
              .query('SELECT name FROM users WHERE id = ?', {
                replacements: [user.userId],
                type: QueryTypes.SELECT,
              })
              .then((res: any) => res[0])
          : Promise.resolve(null),
      ]);

    // Snapshot Partner Annual Sales (Turnover) at enquiry creation time
    // ── DB transaction ────────────────────────────────────────────────────────
    const enquiry = await this.sequelize.transaction(async (transaction) => {
      const lockedPartner = normalized.partnerId
        ? await this.partnerModel.findByPk(normalized.partnerId, {
            attributes: ['id', 'annualTurnover'],
            transaction,
            lock: transaction.LOCK.UPDATE,
          })
        : null;
      const masterTurnover =
        lockedPartner?.annualTurnover != null &&
        Number(lockedPartner.annualTurnover) > 0
          ? Number(lockedPartner.annualTurnover)
          : null;
      const submittedTurnover =
        normalized.partnerAnnualTurnover != null
          ? Number(normalized.partnerAnnualTurnover)
          : null;
      const snapshotTurnover = masterTurnover ?? submittedTurnover;

      if (masterTurnover === null && submittedTurnover !== null) {
        await lockedPartner?.update(
          { annualTurnover: submittedTurnover },
          { transaction },
        );
      }

      const enquiryNo = await this.generateEnquiryNumber(transaction);
      const enquiry = await this.enquiryModel.create(
        {
          ...normalized,
          partnerAnnualTurnover: snapshotTurnover,
          enquiryNo,
          createdBy: user?.userId,
          companyId,
        },
        { transaction },
      );

      if (dto.transportDetails && Array.isArray(dto.transportDetails) && dto.transportDetails.length > 0) {
        const detailsToCreate = dto.transportDetails.map((td, index) => ({
          companyId,
          enquiryId: enquiry.id,
          parentId: enquiry.id,
          sequence: td.sequence != null ? td.sequence : index + 1,
          origin: td.origin.trim(),
          incoterm: td.incoterm.trim(),
          destination: [td.destinationPlace, td.destinationCity, td.destinationCountry]
            .filter(Boolean)
            .join(', ')
            .toUpperCase(),
          destinationCountry: td.destinationCountry?.trim() || null,
          destinationCity: td.destinationCity?.trim() || null,
          destinationPlace: td.destinationPlace?.trim() || null,
          destinationZipCode: td.destinationZipCode?.trim() || null,
          freightRequired: isFreightRequiredForIncoterm(td.incoterm),
        }));
        await this.transportDetailModel.bulkCreate(detailsToCreate, { transaction });
      }

      return enquiry;
    });

    // Synchronize logistics workspace routes
    this.logisticsService
      .syncLogisticsRoutesForEnquiry(enquiry.id, companyId)
      .catch((err) =>
        this.logger.warn(
          `Could not sync logistics routes on enquiry create: ${err?.message}`,
        ),
      );

    // ── Log First Timeline Event (ENQUIRY_CREATED) ──
    await this.enquiryActivityService
      .logEnquiryCreated(enquiry, {
        productName: product?.name,
        partnerName: partner?.entityName,
        creatorName: creator?.name || user?.name,
        quantity: enquiry.quantity,
        user,
      })
      .catch((err) =>
        this.logger.error(
          `[Activity] Failed to log ENQUIRY_CREATED for ${enquiry.enquiryNo}: ${err?.message}`,
        ),
      );

    // ── Fire-and-forget notification ──────────────────────────────────────────
    // Runs AFTER transaction commits.
    // Any failure is caught by dispatch service and logged to notification_logs.
    // This line NEVER throws — enquiry creation is always unaffected.
    const origin =
      enquiry.originPort ||
      [enquiry.originCity, enquiry.originState, enquiry.originCountryId]
        .filter(Boolean)
        .join(', ');

    const destination =
      enquiry.destinationPort ||
      [
        enquiry.destinationCity,
        enquiry.destinationState,
        enquiry.destinationCountry,
      ]
        .filter(Boolean)
        .join(', ');
    const transportDetailsPayload = Array.isArray(dto.transportDetails)
      ? dto.transportDetails.map((route, index) => ({
          sequence: route.sequence != null ? route.sequence : index + 1,
          origin: route.origin,
          incoterm: route.incoterm,
          destination: route.destination,
        }))
      : [];
    const firstTransportRoute = transportDetailsPayload[0];

    this.notificationDispatchService
      .send({
        channel: NotificationChannel.WHATSAPP,
        template: NotificationTemplate.NEW_ENQUIRY,
        recipient: NotificationRecipient.SALES_GROUP,
        entityType: 'Enquiry',
        entityId: enquiry.id,
        companyId: user?.companyId || null,
        payload: {
          enquiryNo: enquiry.enquiryNo,
          customerName: partner?.entityName || undefined,
          partnerAnnualTurnover: enquiry.partnerAnnualTurnover,
          product: product?.name || undefined,
          purity: enquiry.purity || undefined,
          quantity:
            enquiry.quantity != null ? String(enquiry.quantity) : undefined,
          quantityUnit: 'MT',
          packingType: packingType?.name || undefined,
          origin: origin || undefined,
          placeOfLoading: firstTransportRoute?.origin || origin || undefined,
          incoterm: firstTransportRoute?.incoterm || undefined,
          destination:
            firstTransportRoute?.destination || destination || undefined,
          transportDetails:
            transportDetailsPayload.length > 0
              ? transportDetailsPayload
              : undefined,
          shipmentType: enquiry.shipmentType || undefined,
          shipmentDate: enquiry.shipmentDate || undefined,
          bid:
            enquiry.buyingInterest != null
              ? String(enquiry.buyingInterest)
              : undefined,
          bidCurrency: enquiry.bidCurrency || undefined,
          offer:
            enquiry.offerAmount != null
              ? String(enquiry.offerAmount)
              : undefined,
          offerAmount:
            enquiry.offerAmount != null ? enquiry.offerAmount : undefined,
          bidType: enquiry.bidType || undefined,
          note: enquiry.note || undefined,
          partnerRoleName: partnerRoleName || undefined,
          brokerName: broker?.entityName || undefined,
          createdByName: creator?.name || undefined,
          createdAt: new Date(),
        },
      })
      .catch((err) =>
        this.logger.error(
          `[Notification] Unhandled error for ${enquiry.enquiryNo}: ${err?.message}`,
          err?.stack,
        ),
      );

    return enquiry;
  }

  async findAll(query: QueryEnquiryDto) {
    const {
      search,
      businessReference,
      partnerRoleId,
      partnerId,
      productId,
      createdBy,
      status,
      dateFrom,
      dateTo,
      originCountryId,
      shipmentType,
      potentialEnquiry,
      withoutSalesContract,
      withoutPurchaseContract,
      page,
      limit,
    } = query;

    const { limit: finalLimit, offset } = buildPagination(page, limit);
    const normalizedSearch = search?.trim();

    const whereClause: any = {
      ...buildSearchQuery(normalizedSearch, ['enquiryNo']), // Search on enquiryNo directly
    };

    if (businessReference) {
      whereClause.businessTransactionId =
        (await resolveBusinessTransactionId(
          businessReference,
          (query as any).companyId,
        )) ?? -1;
    }

    if (normalizedSearch) {
      const searchPattern = `%${normalizedSearch}%`;
      const searchConditions: any[] = [
        { enquiryNo: { [Op.iLike]: searchPattern } },
        { '$partner.entity_name$': { [Op.iLike]: searchPattern } },
        { '$product.name$': { [Op.iLike]: searchPattern } },
        { '$creator.name$': { [Op.iLike]: searchPattern } },
      ];
      if (isBusinessReferenceSearch(normalizedSearch)) {
        const transactionId = await resolveBusinessTransactionId(
          normalizedSearch,
          (query as any).companyId,
        );
        if (transactionId !== null) {
          searchConditions.push({ businessTransactionId: transactionId });
        }
      }
      whereClause[Op.or] = searchConditions;
      delete whereClause.enquiryNo;
    }

    if (partnerRoleId) whereClause.partnerRoleId = partnerRoleId;
    if (partnerId) whereClause.partnerId = partnerId;
    if (productId) whereClause.productId = productId;
    if (createdBy) whereClause.createdBy = createdBy;
    if (status) {
      if (typeof status === 'string') {
        const statuses = status
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        if (statuses.length > 1) {
          whereClause.status = { [Op.in]: statuses };
        } else if (statuses.length === 1) {
          whereClause.status = statuses[0];
        }
      } else if (Array.isArray(status)) {
        whereClause.status = { [Op.in]: status };
      } else {
        whereClause.status = status;
      }
    }
    if (originCountryId) whereClause.originCountryId = originCountryId;
    if (shipmentType) whereClause.shipmentType = shipmentType;
    if (potentialEnquiry !== undefined)
      whereClause.potentialEnquiry = potentialEnquiry;

    if (withoutSalesContract) {
      whereClause.id = {
        [Op.notIn]: Sequelize.literal(
          `(SELECT enquiry_id FROM sales_contracts WHERE enquiry_id IS NOT NULL AND company_id = ${(query as any).companyId})`,
        ),
      };
    }

    if (withoutPurchaseContract) {
      const companyId = (query as any).companyId;
      const salesContractCondition = {
        [Op.in]: Sequelize.literal(
          `(SELECT enquiry_id FROM sales_contracts WHERE enquiry_id IS NOT NULL AND company_id = ${companyId})`,
        ),
      };
      const withoutPurchaseContractCondition = {
        [Op.notIn]: Sequelize.literal(
          `(SELECT sc.enquiry_id FROM purchase_contracts pc JOIN sales_contracts sc ON pc.sales_contract_id = sc.id WHERE sc.enquiry_id IS NOT NULL AND sc.company_id = ${companyId})`,
        ),
      };
      whereClause.id = {
        [Op.and]: [
          ...(whereClause.id ? [whereClause.id] : []),
          salesContractCondition,
          withoutPurchaseContractCondition,
        ],
      };
    }

    if (dateFrom && dateTo) {
      whereClause.enquiryDate = {
        [Op.between]: [dateFrom, dateTo],
      };
    } else if (dateFrom) {
      whereClause.enquiryDate = {
        [Op.gte]: dateFrom,
      };
    } else if (dateTo) {
      whereClause.enquiryDate = {
        [Op.lte]: dateTo,
      };
    }

    const sortDirection =
      String((query as any).sortOrder || 'DESC').toUpperCase() === 'ASC'
        ? 'ASC'
        : 'DESC';
    const order: Order =
      (query as any).sortBy === 'businessReference'
        ? [
            [
              { model: BusinessTransaction, as: 'businessTransaction' },
              'businessReference',
              sortDirection,
            ],
          ]
        : [
            ['enquiryDate', 'DESC'],
            ['createdAt', 'DESC'],
          ];

    const { rows, count } = await this.enquiryModel.findAndCountAll({
      where: { ...whereClause, companyId: (query as any).companyId },
      ...(withoutPurchaseContract && {
        attributes: {
          include: [
            [
              Sequelize.literal(
                `(SELECT sc.id FROM sales_contracts sc WHERE sc.enquiry_id = "Enquiry"."id" AND sc.company_id = ${(query as any).companyId} LIMIT 1)`,
              ),
              'salesContractId',
            ],
          ],
        },
      }),
      limit: finalLimit,
      offset,
      order,
      include: INCLUDE_RELATIONS,
      distinct: true,
      subQuery: false,
    });

    const now = Date.now();
    const overdueThresholdMs = 15 * 24 * 60 * 60 * 1000;
    const mappedRows = rows.map((row: any) => ({
      id: row.id,
      salesContractId: row.get('salesContractId') || null,
      enquiryNo: row.enquiryNo,
      isOverdue:
        row.createdAt != null &&
        now - new Date(row.createdAt).getTime() >= overdueThresholdMs &&
        row.status !== EnquiryStatus.CLOSED &&
        row.status !== EnquiryStatus.CANCELLED,
      businessTransactionId: row.businessTransactionId ?? null,
      businessReference: row.businessTransaction?.businessReference ?? null,
      enquiryDate: row.enquiryDate,
      roleName: row.partnerRole?.name,
      partnerId: row.partnerId,
      partnerName: row.partner?.entityName,
      partnerAnnualTurnover:
        row.partnerAnnualTurnover != null ? +row.partnerAnnualTurnover : null,
      brokerRoleId: row.brokerRoleId ?? null,
      brokerRoleName: row.brokerRole?.name ?? null,
      brokerId: row.brokerId ?? null,
      brokerName: row.broker?.entityName ?? null,
      productName: row.product?.name,
      originCountryId: row.originCountryId,
      purity: row.purity,
      packingName: row.packingType?.name,
      podName: row.destinationPort || row.podPort || null,
      shipmentType: row.shipmentType,
      quantity: row.quantity != null ? +row.quantity : null,
      shipmentDate: row.shipmentDate,
      buyingInterest: row.buyingInterest != null ? +row.buyingInterest : null,
      bidAmount: row.buyingInterest != null ? +row.buyingInterest : null,
      offerAmount: row.offerAmount != null ? +row.offerAmount : null,
      potentialEnquiry: row.potentialEnquiry,
      status: row.status,
      closureReason: row.closureReason ?? null,
      closureRemark: row.closureRemark ?? null,
      closedBy: row.closedBy ?? null,
      closedByName: row.closedByUser?.name ?? null,
      closedAt: row.closedAt ?? null,
      shipmentMode: row.shipmentMode,
      originPort: row.originPort,
      destinationPort: row.destinationPort,
      originState: row.originState,
      originCity: row.originCity,
      destinationCountry: row.destinationCountry,
      destinationState: row.destinationState,
      destinationCity: row.destinationCity,
      destinationPlace: row.destinationPlace ?? null,
      originZipCode: row.originZipCode,
      destinationZipCode: row.destinationZipCode,
      originStationCode: row.originStationCode,
      destinationStationCode: row.destinationStationCode,
      bidCurrency: row.bidCurrency,
      freightAmount:
        row.freightAmount != null ? +row.freightAmount : null,
      freightCurrency: row.freightCurrency ?? null,
      containerCount: row.containerCount ?? null,
      truckCount: row.truckCount ?? null,
      wagonCount: row.wagonCount ?? null,
      vesselCount: row.vesselCount ?? null,
      bidType: row.bidType || 'TARGET',
      note: row.note || null,
      transportDetails: (row.transportDetails && row.transportDetails.length > 0)
        ? row.transportDetails.map((td: any) => {
            const legacyDestination = parseLegacyDestination(td.destination);
            return {
              id: td.id,
              sequence: td.sequence,
              origin: td.origin,
              incoterm: td.incoterm,
              destinationCountry: td.destinationCountry?.trim() || legacyDestination.destinationCountry,
              destinationCity: td.destinationCity?.trim() || legacyDestination.destinationCity,
              destinationPlace: td.destinationPlace?.trim() || legacyDestination.destinationPlace,
              destinationZipCode: td.destinationZipCode?.trim() || legacyDestination.destinationZipCode,
              freightRequired: isFreightRequiredForIncoterm(td.incoterm),
            };
          })
        : (row.destinationCountry || row.destinationPort || row.destinationCity)
        ? [
            {
              sequence: 1,
              origin: row.originPort || row.originCity || row.originCountryId || '',
              incoterm: row.shipmentType || '',
              destinationCountry: row.destinationCountry || null,
              destinationCity: row.destinationCity || null,
              destinationPlace: row.destinationPlace || row.destinationPort || null,
              destinationZipCode: row.destinationZipCode || null,
              freightRequired: isFreightRequiredForIncoterm(row.shipmentType || ''),
            },
          ]
        : [],
      createdBy: row.createdBy,
      createdByName: row.creator?.name || null,
      creator: row.creator
        ? {
            id: row.creator.id,
            name: row.creator.name,
            email: row.creator.email,
          }
        : null,
    }));

    return buildPaginatedResponse(mappedRows, count, page || 1, finalLimit);
  }

  async findOne(id: string, companyId?: number): Promise<any> {
    const where: any = { id };
    if (companyId) where.companyId = companyId;
    const enquiry = await this.enquiryModel.findOne({
      where,
      include: INCLUDE_RELATIONS,
    });
    if (!enquiry) {
      throw new NotFoundException('Enquiry not found');
    }

    const partner = enquiry.partner?.toJSON() ?? null;
    (enquiry as any).setDataValue('partnerName', partner?.entityName ?? null);
    (enquiry as any).setDataValue('buyerId', enquiry.partnerId);
    (enquiry as any).setDataValue('buyer', partner);

    const linkedSc = (await this.sequelize.models.SalesContract.findOne({
      where: { enquiryId: id },
      include: [
        { model: this.sequelize.models.ShipmentType, as: 'shipmentType' },
        { model: this.sequelize.models.TransportDetail, as: 'transportDetails' },
      ],
    })) as any;

    if (linkedSc) {
      const scIncoterm =
        linkedSc.shipmentType?.code ||
        linkedSc.shipmentType?.name ||
        linkedSc.transportDetails?.[0]?.incoterm;

      (enquiry as any).setDataValue('salesContract', {
        id: linkedSc.id,
        contractNumber: linkedSc.contractNumber,
        shipmentTypeId: linkedSc.shipmentTypeId,
        shipmentType: linkedSc.shipmentType,
        incoterm: scIncoterm,
        transportDetails: linkedSc.transportDetails,
      });

      // If enquiry's transport details are missing incoterm, backfill from sales contract
      if (enquiry.transportDetails && enquiry.transportDetails.length > 0) {
        for (const td of enquiry.transportDetails) {
          if (!td.incoterm && scIncoterm) {
            td.setDataValue('incoterm', scIncoterm);
            td.setDataValue('freightRequired', isFreightRequiredForIncoterm(scIncoterm));
          }
        }
      } else if (scIncoterm) {
        const dest =
          enquiry.destinationCountry ||
          enquiry.destinationPort ||
          enquiry.destinationCity ||
          linkedSc.destinationLocationName ||
          linkedSc.portOfDischarge;
        (enquiry as any).setDataValue('transportDetails', [
          {
            sequence: 1,
            origin:
              enquiry.originPort ||
              enquiry.originCity ||
              enquiry.originCountryId ||
              linkedSc.originLocationName ||
              linkedSc.portOfLoading ||
              '',
            incoterm: scIncoterm,
            destination: dest || '',
            freightRequired: isFreightRequiredForIncoterm(scIncoterm),
          },
        ]);
      }
    }

    const transportDetails = [...(enquiry.transportDetails || [])].sort(
      (a, b) => Number(a.sequence ?? 1) - Number(b.sequence ?? 1),
    );
    if (transportDetails.length > 0) {
      (enquiry as any).setDataValue('transportDetails', transportDetails);
      const defaultDestination = transportDetails[0].destination?.trim();
      if (defaultDestination) {
        (enquiry as any).setDataValue(
          'enquiryDestination',
          defaultDestination,
        );
      }
    }

    return enquiry;
  }

  async update(id: string, dto: UpdateEnquiryDto, user: any): Promise<Enquiry> {
    const companyId: number = user?.companyId;
    const enquiry = await this.findOne(id, companyId);

    // Save old state for update notification differences
    const oldEnquiryData = enquiry.toJSON();

    if (
      dto.partnerRoleId ||
      dto.partnerId ||
      dto.productId ||
      dto.packingTypeId ||
      dto.brokerRoleId ||
      dto.brokerId
    ) {
      await this.validateForeignKeys(
        companyId,
        dto.partnerRoleId,
        dto.partnerId,
        dto.productId,
        dto.packingTypeId,
        dto.brokerRoleId,
        dto.brokerId,
      );
    }

    // Merge current values with incoming update payload for complete state validation
    const merged = { ...enquiry.toJSON(), ...dto };
    const normalizedMerged = this.normalizeLogisticsPayload(merged);
    this.validateCommercials(normalizedMerged);
    // this.validateLogistics(normalizedMerged); // Temporarily disabled — Logistics & Locations section hidden from UI

    if (dto.transportDetails !== undefined && Array.isArray(dto.transportDetails)) {
      for (const [idx, item] of dto.transportDetails.entries()) {
        if (!item.origin?.trim() || !item.incoterm?.trim()) {
          throw new BadRequestException(
            `Transport Details row ${idx + 1} must contain Place of Loading (POL) and Incoterm.`,
          );
        }
        if (!item.destinationCountry?.trim()) {
          throw new BadRequestException(
            `Transport Details row ${idx + 1} requires Destination Country.`,
          );
        }
        if (
          requiresPodForShipment(item.incoterm) &&
          !item.destinationPlace?.trim()
        ) {
          throw new BadRequestException(
            `Transport Details row ${idx + 1} requires POD for FCL or Vessel shipment.`,
          );
        }
      }
    }

    // Apply normalization to actual delta properties for DB update
    const normalizedDto = this.normalizeLogisticsPayload(dto);
    const explicitlyUpdatedDestinationFields = new Set(
      ENQUIRY_DESTINATION_FIELDS.filter((field) =>
        Object.prototype.hasOwnProperty.call(normalizedDto, field),
      ),
    );
    const transportDestinationChanged =
      dto.transportDetails !== undefined &&
      getTransportDestinationSignature(oldEnquiryData.transportDetails) !==
        getTransportDestinationSignature(dto.transportDetails);
    const destinationChanged =
      explicitlyUpdatedDestinationFields.size > 0 ||
      transportDestinationChanged;
    if (normalizedDto.status === EnquiryStatus.CLOSED) {
      normalizedDto.closureReason =
        normalizedDto.closureReason || (dto as any).closureReason || null;
      normalizedDto.closureRemark =
        normalizedDto.closureRemark || (dto as any).closureRemark || null;
      normalizedDto.closedBy = user?.userId || null;
      normalizedDto.closedAt = new Date();
    } else if (
      normalizedDto.status &&
      normalizedDto.status !== EnquiryStatus.CLOSED
    ) {
      normalizedDto.closureReason = null;
      normalizedDto.closureRemark = null;
      normalizedDto.closedBy = null;
      normalizedDto.closedAt = null;
    }

    // Preserve partner turnover snapshot — already saved enquiries must never be altered automatically
    delete normalizedDto.partnerAnnualTurnover;

    const effectiveStatus = normalizedDto.status || enquiry.status;
    const hasUpdatedFreightConfirmation =
      effectiveStatus === EnquiryStatus.CONFIRMED &&
      normalizedDto.freightAmount != null &&
      (normalizedDto.containerCount != null ||
        normalizedDto.truckCount != null ||
        normalizedDto.wagonCount != null ||
        normalizedDto.vesselCount != null);
    if (hasUpdatedFreightConfirmation) {
      normalizedDto.freightConfirmationViewed = false;
    }

    await this.sequelize.transaction(async (transaction) => {
      await enquiry.update(
        {
          ...normalizedDto,
          updatedBy: user?.userId,
        },
        { transaction },
      );

      if (dto.transportDetails !== undefined) {
        await this.transportDetailModel.destroy({
          where: { enquiryId: id },
          transaction,
        });
        if (Array.isArray(dto.transportDetails) && dto.transportDetails.length > 0) {
          const detailsToCreate = dto.transportDetails.map((td, index) => ({
            companyId,
            enquiryId: id,
            parentId: id,
            sequence: td.sequence != null ? td.sequence : index + 1,
            origin: td.origin.trim(),
            incoterm: td.incoterm.trim(),
            destination: [td.destinationPlace, td.destinationCity, td.destinationCountry]
              .filter(Boolean)
              .join(', ')
              .toUpperCase(),
            destinationCountry: td.destinationCountry?.trim() || null,
            destinationCity: td.destinationCity?.trim() || null,
            destinationPlace: td.destinationPlace?.trim() || null,
            destinationZipCode: td.destinationZipCode?.trim() || null,
            freightRequired: isFreightRequiredForIncoterm(td.incoterm),
          }));
          await this.transportDetailModel.bulkCreate(detailsToCreate, { transaction });
        }
      }

      if (destinationChanged) {
        const destinationSource = {
          ...enquiry.toJSON(),
          transportDetails:
            dto.transportDetails !== undefined
              ? dto.transportDetails
              : enquiry.transportDetails,
        };
        const destination = resolveEnquiryDestination(
          destinationSource,
          explicitlyUpdatedDestinationFields,
          transportDestinationChanged,
        );
        await this.sequelize.models.SalesContract.update(
          {
            destinationSelectionMode: 'enquiry',
            enquiryDestination: destination.destination,
            destinationCountry: destination.country,
            updatedBy: user?.userId,
          },
          {
            where: { enquiryId: id, companyId },
            transaction,
          },
        );
      }

      if (normalizedDto.status === EnquiryStatus.CONFIRMED) {
        await this.businessTransactionService.ensureForEnquiry(
          id,
          user?.userId,
          transaction,
        );
      }
    });

    const updatedEnquiry = await enquiry.reload({ include: INCLUDE_RELATIONS });

    if (hasUpdatedFreightConfirmation) {
      this.notificationsGateway?.server?.emit('freight-confirmation:updated', {
        enquiryId: id,
        companyId,
      });
    }

    // Synchronize logistics workspace routes with latest Transport Details
    await this.logisticsService
      .syncLogisticsRoutesForEnquiry(id, companyId)
      .catch((err) =>
        this.logger.warn(
          `Could not sync logistics routes on enquiry update: ${err?.message}`,
        ),
      );

    // ── Log Bid & Offer / Price Changes ──
    await this.enquiryActivityService
      .logPriceChange(id, oldEnquiryData, normalizedDto, user)
      .catch((err) =>
        this.logger.error(
          `[Activity] Failed to log price change for ${id}: ${err?.message}`,
        ),
      );

    // ── Log Status Changes ──
    if (
      normalizedDto.status &&
      normalizedDto.status !== oldEnquiryData.status
    ) {
      await this.enquiryActivityService
        .createActivity({
          enquiryId: id,
          activityType: 'STATUS_CHANGED',
          changedByUserId: user?.userId || null,
          metadata: {
            oldStatus: oldEnquiryData.status,
            newStatus: normalizedDto.status,
            updatedByName: user?.name,
          },
        })
        .catch((err) =>
          this.logger.error(
            `[Activity] Failed to log status change for ${id}: ${err?.message}`,
          ),
        );
    }

    // ── Transport Management Real-Time Notifications ──────────────────────────
    this.notifyTransportTeam(
      updatedEnquiry,
      (updatedEnquiry.product as any)?.name,
      (updatedEnquiry.partner as any)?.entityName,
      user?.companyId,
    ).catch((err) => {
      this.logger.error(
        `[Transport Notification] Error: ${err?.message}`,
        err?.stack,
      );
    });

    // ── Manual Save & Notify ──────────────────────────────────────────────────
    if (dto.notifyGroup) {
      const payload = {
        oldEnquiry: oldEnquiryData,
        newEnquiry: updatedEnquiry.toJSON(),
        updatedByName: user?.name,
      };

      const changesMessage = WhatsAppTemplates.enquiryUpdated(payload);

      if (changesMessage) {
        this.notificationDispatchService
          .send({
            channel: NotificationChannel.WHATSAPP,
            template: NotificationTemplate.ENQUIRY_UPDATED,
            recipient: NotificationRecipient.SALES_GROUP,
            entityType: 'Enquiry',
            entityId: updatedEnquiry.id,
            companyId: user?.companyId || null,
            payload, // The template handler inside dispatch service will recreate it or we can just send the generated message? Wait, `send` requires `payload`. Dispatch service calls `WhatsAppTemplates.enquiryUpdated` again.
          })
          .catch((err) => {
            this.logger.error(
              `[Notification] Unhandled error for ${updatedEnquiry.enquiryNo} update: ${err?.message}`,
              err?.stack,
            );
          });
      }
    }

    return updatedEnquiry;
  }

  async remove(id: string, reason?: string, user?: any): Promise<void> {
    const enquiry = await this.findOne(id, user?.companyId);

    const oldValue = {
      ...enquiry.toJSON(),
      deletedAt: new Date(),
      deletedBy: user?.userId,
      deleteReason: reason || 'Deactivated',
    };

    await enquiry.destroy();

    if (user) {
      await this.auditService.writeLog({
        clientId: user.clientId || null,
        companyId: user.companyId || null,
        userId: user.userId,
        entityType: 'Enquiry',
        entityId: null, // UUID cannot be stored in integer column
        action: 'DELETE',
        oldValue,
        newValue: null,
      });
    }
  }

  async getTransportDetails(
    enquiryId: string,
    companyId: number,
  ): Promise<any[]> {
    const details = await this.transportDetailModel.findAll({
      where: { enquiryId, companyId },
      order: [
        ['sequence', 'ASC'],
        ['createdAt', 'ASC'],
      ],
    });
    if (details.length > 0) {
      return details.map((d) => {
        const legacyDestination = parseLegacyDestination(d.destination);
        return {
          id: d.id,
          sequence: d.sequence,
          origin: d.origin,
          incoterm: d.incoterm,
          destination: d.destination,
          destinationCountry:
            d.destinationCountry?.trim() || legacyDestination.destinationCountry,
          destinationCity:
            d.destinationCity?.trim() || legacyDestination.destinationCity,
          destinationPlace:
            d.destinationPlace?.trim() || legacyDestination.destinationPlace,
          destinationZipCode:
            d.destinationZipCode?.trim() || legacyDestination.destinationZipCode,
          freightRequired: isFreightRequiredForIncoterm(d.incoterm),
        };
      });
    }

    const eq = await this.enquiryModel.findOne({
      where: { id: enquiryId, companyId },
      attributes: [
        'id',
        'originPort',
        'originCity',
        'originCountryId',
        'shipmentType',
        'destinationCountry',
        'destinationPort',
        'destinationCity',
      ],
    });
    const dest =
      eq?.destinationCountry || eq?.destinationPort || eq?.destinationCity;
    if (dest) {
      return [
        {
          sequence: 1,
          origin: eq.originPort || eq.originCity || eq.originCountryId || '',
          incoterm: eq.shipmentType || '',
          destination: dest,
          freightRequired: isFreightRequiredForIncoterm(eq.shipmentType || ''),
        },
      ];
    }
    return [];
  }

  async updateTransportDetails(
    enquiryId: string,
    companyId: number,
    transportDetails: any[],
  ): Promise<any[]> {
    const enquiry = await this.findOne(enquiryId, companyId);
    if (!Array.isArray(transportDetails)) {
      transportDetails = [];
    }

    for (const [idx, item] of transportDetails.entries()) {
      if (!item.origin?.trim() || !item.incoterm?.trim()) {
        throw new BadRequestException(
          `Transport Details row ${idx + 1} must contain Place of Loading (POL) and Incoterm.`,
        );
      }
      if (!item.destinationCountry?.trim()) {
        throw new BadRequestException(
          `Transport Details row ${idx + 1} requires Destination Country.`,
        );
      }
      if (
        requiresPodForShipment(item.incoterm) &&
        !item.destinationPlace?.trim()
      ) {
        throw new BadRequestException(
          `Transport Details row ${idx + 1} requires POD for FCL or Vessel shipment.`,
        );
      }
    }

    await this.sequelize.transaction(async (transaction) => {
      await this.transportDetailModel.destroy({
        where: { enquiryId, companyId },
        transaction,
      });

      if (transportDetails.length > 0) {
        const toCreate = transportDetails.map((td, index) => ({
          companyId,
          enquiryId,
          parentId: enquiryId,
          sequence: td.sequence != null ? td.sequence : index + 1,
          origin: td.origin.trim(),
          incoterm: td.incoterm.trim(),
          destination: [td.destinationPlace, td.destinationCity, td.destinationCountry]
            .filter(Boolean)
            .join(', ')
            .toUpperCase() || td.destination?.trim() || '',
          destinationCountry: td.destinationCountry?.trim() || null,
          destinationCity: td.destinationCity?.trim() || null,
          destinationPlace: td.destinationPlace?.trim() || null,
          destinationZipCode: td.destinationZipCode?.trim() || null,
          freightRequired: isFreightRequiredForIncoterm(td.incoterm),
        }));
        await this.transportDetailModel.bulkCreate(toCreate, { transaction });
      }

      const destination = resolveEnquiryDestination(
        {
          ...enquiry.toJSON(),
          transportDetails,
        },
        new Set(),
        true,
      );
      await this.sequelize.models.SalesContract.update(
        {
          destinationSelectionMode: 'enquiry',
          enquiryDestination: destination.destination,
          destinationCountry: destination.country,
        },
        {
          where: { enquiryId, companyId },
          transaction,
        },
      );
    });

    const hasFreightRequired = transportDetails.some((td) =>
      isFreightRequiredForIncoterm(td.incoterm),
    );
    if (hasFreightRequired) {
      this.notifyTransportTeam(
        enquiry,
        (enquiry.product as any)?.name,
        (enquiry.partner as any)?.entityName,
        companyId,
      ).catch((err) => {
        this.logger.error(
          `[Transport Notification] Error: ${err?.message}`,
          err?.stack,
        );
      });
    }

    // Synchronize logistics workspace routes with updated Transport Details
    await this.logisticsService
      .syncLogisticsRoutesForEnquiry(enquiryId, companyId)
      .catch((err) =>
        this.logger.warn(
          `Could not sync logistics routes on updateTransportDetails: ${err?.message}`,
        ),
      );

    return this.getTransportDetails(enquiryId, companyId);
  }

  async getDestinations(
    enquiryId: string,
    companyId: number,
  ): Promise<string[]> {
    const rows = await this.enquiryDestinationModel.findAll({
      where: { enquiryId, companyId },
      order: [['createdAt', 'ASC']],
      attributes: ['destination'],
    });
    return rows.map((r) => r.destination);
  }

  async updateDestinations(
    enquiryId: string,
    companyId: number,
    destinations: string[],
  ): Promise<string[]> {
    await this.findOne(enquiryId, companyId);
    const cleaned = destinations.map((s) => s.trim()).filter(Boolean);

    await this.sequelize.transaction(async (transaction) => {
      await this.enquiryDestinationModel.destroy({
        where: { enquiryId, companyId },
        transaction,
      });
      if (cleaned.length > 0) {
        await this.enquiryDestinationModel.bulkCreate(
          cleaned.map((destination) => ({ enquiryId, companyId, destination })),
          { transaction },
        );
      }
    });

    return cleaned;
  }

  async notifyTransportTeam(
    enquiry: Enquiry,
    productName: string,
    buyerName: string,
    companyId?: number,
  ): Promise<void> {
    if (!enquiry?.id) return;

    try {
      // Fetch users with access to the Transport Management page (logistics:read)
      // Delegating to RbacService directly instead of raw queries in the business layer
      // The exact resource mapping in the database (phase-15-logistics.ts) is module='logistics', action='VIEW'
      const userIds = await this.rbacService.getUsersWithPermission(
        'logistics',
        'VIEW',
        companyId || null,
        enquiry.createdBy,
      );

      if (userIds.length > 0) {
        const payload = {
          enquiryId: enquiry.id,
          enquiryNumber: enquiry.enquiryNo,
          productName: productName || 'Unknown Product',
          buyerName: buyerName || 'Unknown Buyer',
          quantity: enquiry.quantity,
          createdAt: enquiry.createdAt,
        };

        for (const uid of userIds) {
          this.notificationsGateway.emitToUser(
            uid,
            'transport:new-enquiry',
            payload,
          );
        }

        await this.notificationsService.createNotification({
          recipients: userIds,
          type: NotificationType.ENQUIRY,
          referenceType: 'transport_new_enquiry',
          referenceId: 0,
          title: 'New Transport Request',
          category: 'SYSTEM',
          companyId,
          payload,
        });
      }
    } catch (err) {
      this.logger.error(
        `Error notifying transport team: ${err.message}`,
        err.stack,
      );
    }
  }

  async getActivity(
    id: string,
    options?: { limit?: number; offset?: number; before?: number },
  ) {
    await this.findOne(id);
    return this.enquiryActivityService.getActivityTimeline(id, options);
  }

  async createActivity(id: string, body: any, user?: any) {
    await this.findOne(id);
    return this.enquiryActivityService.createActivity({
      enquiryId: id,
      activityType: body.activityType || body.type || 'FOLLOW_UP',
      message: body.message,
      bidAmount: body.bidAmount,
      offerAmount: body.offerAmount,
      currency: body.currency,
      changedByUserId: user?.userId || body.changedByUserId,
      metadata: body.metadata || {},
    });
  }

  async getPriceHistory(id: string) {
    return this.enquiryActivityService.getPriceHistory(id);
  }
}
