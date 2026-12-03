import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Sequelize } from 'sequelize-typescript';
import { Op } from 'sequelize';
import { Partner } from './partner.model';
import { PartnerContact } from './partner-contact.model';
import { PartnerProduct } from './partner-product.model';
import { PartnerFollowUp } from './partner-followup.model';
import { PartnerDnbReport } from './partner-dnb-report.model';
import { PartnerRole } from '../partner-role/partner-role.model';
import { Product } from '../product/product.model';
import { PartnerRoleDynamicConfig } from '../partner-role/partner-role-dynamic-config.model';
import { CreatePartnerDto } from './dto/create-partner.dto';
import { UpdatePartnerDto } from './dto/update-partner.dto';
import { QueryPartnerDto } from './dto/query-partner.dto';
import { buildPagination } from '../common/pagination.helper';
import { buildSearchQuery } from '../common/search.helper';
import { buildPaginatedResponse } from '../common/response.helper';
import { DeletionValidatorService } from '../deletion-validator.service';
import { AuditService } from '../../audit/services/audit.service';

const INCLUDE_RELATIONS = [
  {
    model: PartnerRole,
    attributes: ['id', 'name'],
    where: { isActive: true },
    required: false,
  },
  {
    model: PartnerContact,
    attributes: [
      'id',
      'name',
      'designation',
      'phone',
      'email',
      'communicationType',
      'isPrimary',
    ],
    required: false,
  },
  {
    model: Product,
    attributes: ['id', 'name'],
    where: { isActive: true },
    required: false,
  },
  {
    model: PartnerFollowUp,
    where: { isActive: true },
    required: false,
    attributes: [
      'id',
      'followupDate',
      'nextFollowupDate',
      'status',
      'communicationType',
    ],
  },
  {
    model: PartnerDnbReport,
    as: 'latestDnbReport',
    required: false,
  },
  {
    model: PartnerDnbReport,
    as: 'dnbReports',
    required: false,
  },
];

@Injectable()
export class PartnerService {
  constructor(
    @InjectModel(Partner)
    private readonly partnerModel: typeof Partner,
    @InjectModel(PartnerContact)
    private readonly partnerContactModel: typeof PartnerContact,
    @InjectModel(PartnerProduct)
    private readonly partnerProductModel: typeof PartnerProduct,
    @InjectModel(PartnerRole)
    private readonly partnerRoleModel: typeof PartnerRole,
    @InjectModel(Product)
    private readonly productModel: typeof Product,
    @InjectModel(PartnerRoleDynamicConfig)
    private readonly dynamicConfigModel: typeof PartnerRoleDynamicConfig,
    private sequelize: Sequelize,
    private readonly deletionValidator: DeletionValidatorService,
    private readonly auditService: AuditService,
  ) {}

  private async validateForeignKeys(
    partnerRoleId?: number,
    productIds?: number[],
  ) {
    if (partnerRoleId) {
      const role = await this.partnerRoleModel.findOne({
        where: { id: partnerRoleId, isActive: true },
      });
      if (!role)
        throw new BadRequestException('Partner Role not found or inactive');
    }
    if (productIds && productIds.length > 0) {
      const products = await this.productModel.findAll({
        where: { id: { [Op.in]: productIds }, isActive: true },
      });
      if (products.length !== productIds.length) {
        throw new BadRequestException(
          'One or more Products not found or inactive',
        );
      }
    }
  }

  async create(dto: CreatePartnerDto, user?: any): Promise<Partner> {
    const companyId: number = user?.companyId;
    const normalizedName = dto.entityName.trim().toUpperCase();

    if (dto.address) dto.address = dto.address.trim();
    if (dto.city) dto.city = dto.city.trim();
    if (dto.contactEmail)
      dto.contactEmail = dto.contactEmail.trim().toLowerCase();

    await this.validateForeignKeys(dto.partnerRoleId, dto.productIds);

    return await this.sequelize.transaction(async (transaction) => {
      const { contacts, productIds, ...partnerData } = dto;
      const partner = await this.partnerModel.create(
        {
          ...partnerData,
          entityName: normalizedName,
          companyId,
        },
        { transaction },
      );

      if (dto.contacts && dto.contacts.length > 0) {
        const contactsPayload = dto.contacts.map((c) => ({
          ...c,
          partnerId: partner.id,
        }));
        await this.partnerContactModel.bulkCreate(contactsPayload, {
          transaction,
        });
      }

      if (dto.productIds && dto.productIds.length > 0) {
        const uniqueProductIds = [...new Set(dto.productIds)];
        const productsPayload = uniqueProductIds.map((pId) => ({
          partnerId: partner.id,
          productId: pId,
        }));
        await this.partnerProductModel.bulkCreate(productsPayload, {
          transaction,
        });
      }

      return partner;
    });
  }

  async findAll(
    query: QueryPartnerDto & {
      allowedPartnerRoleIds?: number[];
      companyId?: number;
    },
  ) {
    const {
      search,
      isActive,
      partnerRoleId,
      country,
      dnbRiskFactor,
      page,
      limit,
      allowedPartnerRoleIds,
    } = query;
    const { limit: finalLimit, offset } = buildPagination(page, limit);

    const whereClause: any = {};
    // Tenant isolation — always scope to active company
    if (query.companyId) whereClause.companyId = query.companyId;

    if (search && search.trim()) {
      const searchTrim = search.trim();
      const searchEscaped = searchTrim.replace(/'/g, "''");
      const digitsOnly = searchTrim.replace(/\D/g, '');
      const searchPattern = `%${searchEscaped}%`;

      const searchConditions: any[] = [
        { entityName: { [Op.iLike]: searchPattern } },
        { contactEmail: { [Op.iLike]: searchPattern } },
        { city: { [Op.iLike]: searchPattern } },
      ];

      let contactSql = `("pc"."name" ILIKE '${searchPattern}' OR "pc"."email" ILIKE '${searchPattern}' OR "pc"."phone" ILIKE '${searchPattern}')`;
      if (digitsOnly.length >= 3) {
        const digitsEscaped = digitsOnly.replace(/'/g, "''");
        contactSql += ` OR (REGEXP_REPLACE("pc"."phone", '[^0-9]', '', 'g') ILIKE '%${digitsEscaped}%')`;
      }

      searchConditions.push(
        Sequelize.literal(`EXISTS (
          SELECT 1 FROM "partner_contacts" AS "pc"
          WHERE "pc"."partner_id" = "Partner"."id"
          AND (${contactSql})
        )`),
      );

      whereClause[Op.or] = searchConditions;
    }

    if (isActive !== undefined) {
      whereClause.isActive = isActive;
    }
    if (partnerRoleId) {
      whereClause.partnerRoleId = partnerRoleId;
    }
    if (country) {
      const cTrim = country.trim();
      const cLower = cTrim.toLowerCase();
      if (
        cLower === 'china' ||
        cLower.includes('people') ||
        cLower.includes('republic of china') ||
        cLower === 'cn' ||
        cLower === 'chn'
      ) {
        whereClause[Op.or] = [
          { country: { [Op.iLike]: '%China%' } },
          { country: { [Op.iLike]: '%People%Republic of China%' } },
        ];
      } else {
        whereClause.country = { [Op.iLike]: `%${cTrim}%` };
      }
    }

    // RBAC-based restriction: limit to allowed partner role IDs
    if (allowedPartnerRoleIds && allowedPartnerRoleIds.length > 0) {
      if (whereClause.partnerRoleId) {
        // Already filtered by a specific role — confirmed allowed by controller
        // no-op (whereClause.partnerRoleId is already set)
      } else {
        whereClause.partnerRoleId = { [Op.in]: allowedPartnerRoleIds };
      }
    }

    // Handle D&B Risk Factor / Failure Score filter dynamically on latestDnbReport relation
    const filterKey = dnbRiskFactor ? dnbRiskFactor.toUpperCase() : null;

    const includes = INCLUDE_RELATIONS.map((inc) => {
      if ((inc as any).as === 'latestDnbReport') {
        if (filterKey && filterKey !== 'UNKNOWN') {
          let whereCond: any = {};
          const safeIntScore = `CASE WHEN "latestDnbReport"."failure_score" ~ '^[0-9]+$' THEN CAST("latestDnbReport"."failure_score" AS INTEGER) ELSE NULL END`;
          if (filterKey === 'VERY_LOW') {
            whereCond = {
              [Op.or]: [
                Sequelize.literal(`(${safeIntScore} BETWEEN 90 AND 100)`),
                { failureScore: 'VERY_LOW' },
              ],
            };
          } else if (filterKey === 'LOW') {
            whereCond = {
              [Op.or]: [
                Sequelize.literal(`(${safeIntScore} BETWEEN 75 AND 89)`),
                { failureScore: 'LOW' },
                { riskFactor: 'LOW' },
              ],
            };
          } else if (filterKey === 'MODERATE_LOW') {
            whereCond = {
              [Op.or]: [
                Sequelize.literal(`(${safeIntScore} BETWEEN 60 AND 74)`),
                { failureScore: 'MODERATE_LOW' },
              ],
            };
          } else if (filterKey === 'MODERATE') {
            whereCond = {
              [Op.or]: [
                Sequelize.literal(`(${safeIntScore} BETWEEN 40 AND 59)`),
                { failureScore: 'MODERATE' },
                { riskFactor: 'MODERATE' },
              ],
            };
          } else if (filterKey === 'HIGH') {
            whereCond = {
              [Op.or]: [
                Sequelize.literal(`(${safeIntScore} BETWEEN 20 AND 39)`),
                { failureScore: 'HIGH' },
                { riskFactor: 'HIGH' },
              ],
            };
          } else if (filterKey === 'VERY_HIGH') {
            whereCond = {
              [Op.or]: [
                Sequelize.literal(`(${safeIntScore} BETWEEN 1 AND 19)`),
                { failureScore: 'VERY_HIGH' },
              ],
            };
          }

          return {
            ...inc,
            where: whereCond,
            required: true,
          };
        }
      }
      return inc;
    });

    if (filterKey === 'UNKNOWN') {
      whereClause['$latestDnbReport.id$'] = { [Op.is]: null };
    }

    const { rows, count } = await this.partnerModel.findAndCountAll({
      where: whereClause,
      attributes: {
        include: [
          [
            Sequelize.literal(`(
              SELECT COUNT(DISTINCT "q"."id")::int
              FROM "quotations" AS "q"
              WHERE "q"."buyer_id" = "Partner"."id"
              AND "q"."deleted_at" IS NULL
              AND "q"."status" != 'Draft'
            )`),
            'quotationCount',
          ],
        ],
      },
      limit: finalLimit,
      offset,
      order: [['entityName', 'ASC']],
      include: includes,
      distinct: true,
    });

    return buildPaginatedResponse(rows, count, page || 1, finalLimit);
  }

  /**
   * Lightweight dropdown endpoint — returns only id + entityName.
   * Supports server-side search (ILIKE), pagination (for infinite scroll),
   * and optional roleName filter (JOIN on partner_roles by name).
   *
   * Returns a paginated envelope { data, total, page, totalPages }.
   * Existing callers that use `res.data?.data || res.data || []` continue to work.
   */
  async findOptions(params: {
    partnerRoleId?: number;
    roleName?: string;
    search?: string;
    allowedPrefixes?: string[];
    isActive?: boolean;
    limit?: number;
    page?: number;
    includeContacts?: boolean;
    companyId?: number;
  }): Promise<{
    data: {
      id: number;
      entityName: string;
      linkedCompanyId?: number | null;
      contacts?: any[];
    }[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const where: any = {
      isActive: params.isActive !== undefined ? params.isActive : true,
    };
    // Tenant isolation
    if (params.companyId) where.companyId = params.companyId;

    if (params.partnerRoleId) {
      where.partnerRoleId = params.partnerRoleId;
    }
    if (params.allowedPrefixes && params.allowedPrefixes.length > 0) {
      where.entityName = {
        [Op.or]: params.allowedPrefixes.map((p) => ({
          [Op.iLike]: `${p.trim()}%`,
        })),
      };
    }
    if (params.search && params.search.trim()) {
      const searchTrim = params.search.trim();
      const searchEscaped = searchTrim.replace(/'/g, "''");
      const digitsOnly = searchTrim.replace(/\D/g, '');
      const searchPattern = `%${searchEscaped}%`;

      let contactSql = `("pc"."name" ILIKE '${searchPattern}' OR "pc"."email" ILIKE '${searchPattern}' OR "pc"."phone" ILIKE '${searchPattern}')`;
      if (digitsOnly.length >= 3) {
        const digitsEscaped = digitsOnly.replace(/'/g, "''");
        contactSql += ` OR (REGEXP_REPLACE("pc"."phone", '[^0-9]', '', 'g') ILIKE '%${digitsEscaped}%')`;
      }

      where[Op.or] = [
        { entityName: { [Op.iLike]: searchPattern } },
        { contactEmail: { [Op.iLike]: searchPattern } },
        Sequelize.literal(`EXISTS (
          SELECT 1 FROM "partner_contacts" AS "pc"
          WHERE "pc"."partner_id" = "Partner"."id"
          AND (${contactSql})
        )`),
      ];
    }

    const limit = Math.min(Math.max(params.limit || 10, 1), 50);
    const page = Math.max(params.page || 1, 1);
    const offset = (page - 1) * limit;

    // Build include for roleName JOIN (e.g. for Importer-only dropdown)
    const include: any[] = [];
    if (params.roleName) {
      const roles = params.roleName
        .split(',')
        .map((r) => r.trim())
        .filter(Boolean);
      const roleCondition =
        roles.length > 1
          ? { [Op.or]: roles.map((r) => ({ [Op.iLike]: r })) }
          : { [Op.iLike]: params.roleName.trim() };

      include.push({
        model: this.partnerRoleModel,
        attributes: [],
        where: { name: roleCondition },
        required: true,
      });
    }

    if (params.includeContacts) {
      include.push({
        model: PartnerContact,
        as: 'contacts',
        attributes: [
          'id',
          'name',
          'designation',
          'phone',
          'email',
          'communicationType',
          'isPrimary',
        ],
        required: false,
      });
    }

    const { rows, count } = await this.partnerModel.findAndCountAll({
      where,
      attributes: ['id', 'entityName', 'annualTurnover', 'linkedCompanyId'],
      order: [['entityName', 'ASC']],
      limit,
      offset,
      include,
      distinct: true,
    });

    return {
      data: rows.map((r) => ({
        id: r.id,
        entityName: r.entityName,
        annualTurnover:
          r.annualTurnover != null ? Number(r.annualTurnover) : null,
        linkedCompanyId: r.linkedCompanyId ?? null,
        ...(params.includeContacts && { contacts: r.contacts || [] }),
      })),
      total: count,
      page,
      totalPages: Math.ceil(count / limit),
    };
  }

  async findOne(id: number, companyId?: number): Promise<Partner> {
    const where: any = { id, isActive: true };
    if (companyId) where.companyId = companyId;
    const partner = await this.partnerModel.findOne({
      where,
      include: INCLUDE_RELATIONS,
    });
    if (!partner) {
      throw new NotFoundException('Partner not found');
    }
    return partner;
  }

  async getDistinctCountries(companyId?: number): Promise<string[]> {
    const where: any = { isActive: true };
    if (companyId) where.companyId = companyId;
    const results = await this.partnerModel.findAll({
      attributes: [
        [Sequelize.fn('DISTINCT', Sequelize.col('country')), 'country'],
      ],
      where,
      raw: true,
    });
    return results
      .map((r: any) => r.country)
      .filter(Boolean)
      .sort();
  }

  async findOneActive(id: number, companyId?: number): Promise<Partner> {
    return this.findOne(id, companyId);
  }

  async findOneAnyState(id: number, companyId?: number): Promise<Partner> {
    const where: any = { id };
    if (companyId) where.companyId = companyId;
    const partner = await this.partnerModel.findOne({
      where,
      include: INCLUDE_RELATIONS,
    });
    if (!partner) {
      throw new NotFoundException('Partner not found');
    }
    return partner;
  }

  async update(
    id: number,
    dto: UpdatePartnerDto,
    user?: any,
  ): Promise<Partner> {
    const companyId: number = user?.companyId;
    const partner = await this.findOneAnyState(id, companyId);

    if (dto.entityName) {
      dto.entityName = dto.entityName.trim().toUpperCase();
    }
    if (dto.address) {
      dto.address = dto.address.trim();
    }
    if (dto.city) {
      dto.city = dto.city.trim();
    }
    if (dto.contactEmail) {
      dto.contactEmail = dto.contactEmail.trim().toLowerCase();
    }

    if (dto.partnerRoleId || dto.productIds) {
      await this.validateForeignKeys(dto.partnerRoleId, dto.productIds);
    }

    const oldTurnover =
      partner.annualTurnover != null ? Number(partner.annualTurnover) : null;
    const newTurnover =
      dto.annualTurnover !== undefined
        ? dto.annualTurnover != null
          ? Number(dto.annualTurnover)
          : null
        : undefined;
    const turnoverChanged =
      newTurnover !== undefined && newTurnover !== oldTurnover;

    await this.sequelize.transaction(async (transaction) => {
      const { contacts, productIds, ...updateData } = dto;
      await partner.update(updateData, { transaction });

      if (dto.contacts !== undefined) {
        await this.partnerContactModel.destroy({
          where: { partnerId: id },
          transaction,
        });
        if (dto.contacts.length > 0) {
          const contactsPayload = dto.contacts.map((c) => ({
            ...c,
            partnerId: id,
          }));
          await this.partnerContactModel.bulkCreate(contactsPayload, {
            transaction,
          });
        }
      }

      if (dto.productIds !== undefined) {
        await this.partnerProductModel.destroy({
          where: { partnerId: id },
          transaction,
        });
        if (dto.productIds.length > 0) {
          const uniqueProductIds = [...new Set(dto.productIds)];
          const productsPayload = uniqueProductIds.map((pId) => ({
            partnerId: id,
            productId: pId,
          }));
          await this.partnerProductModel.bulkCreate(productsPayload, {
            transaction,
          });
        }
      }
    });

    if (turnoverChanged) {
      await this.auditService.writeLog({
        clientId: user?.clientId || null,
        companyId: user?.companyId || null,
        userId: user?.userId || null,
        entityType: 'Partner',
        entityId: partner.id,
        action: 'UPDATE',
        oldValue: { annualTurnover: oldTurnover },
        newValue: { annualTurnover: newTurnover },
      });
    }

    return partner.reload({ include: INCLUDE_RELATIONS });
  }

  async restore(id: number, user: any): Promise<Partner> {
    const partner = await this.findOneAnyState(id, user?.companyId);
    const oldIsActive = partner.isActive;
    await partner.update({ isActive: true });

    await this.auditService.writeLog({
      clientId: user.clientId || null,
      companyId: user.companyId || null,
      userId: user.userId,
      entityType: 'Partner',
      entityId: partner.id,
      action: 'RESTORE',
      oldValue: { isActive: oldIsActive },
      newValue: { isActive: true },
    });

    return partner;
  }

  async remove(id: number, reason?: string, user?: any): Promise<Partner> {
    const partner = await this.findOneActive(id, user?.companyId);
    await partner.update({ isActive: false });

    if (user) {
      await this.auditService.writeLog({
        clientId: user.clientId || null,
        companyId: user.companyId || null,
        userId: user.userId,
        entityType: 'Partner',
        entityId: id,
        action: 'DELETE',
        oldValue: {
          isActive: true,
          deletedAt: new Date(),
          deletedBy: user.userId,
          deleteReason: reason || 'Deactivated',
        },
        newValue: { isActive: false },
      });
    }

    return partner;
  }

  async removePermanent(id: number, reason: string, user: any): Promise<void> {
    const partner = await this.findOneAnyState(id, user?.companyId);

    const oldValue = {
      ...partner.toJSON(),
      deletedAt: new Date(),
      deletedBy: user?.userId,
      deleteReason: reason || 'No reason provided',
    };

    await this.partnerContactModel.destroy({ where: { partnerId: id } });
    await this.partnerProductModel.destroy({ where: { partnerId: id } });

    await partner.destroy();

    if (user) {
      await this.auditService.writeLog({
        clientId: user.clientId || null,
        companyId: user.companyId || null,
        userId: user.userId,
        entityType: 'Partner',
        entityId: id,
        action: 'FORCE_DELETE',
        oldValue,
        newValue: null,
      });
    }
  }
}
