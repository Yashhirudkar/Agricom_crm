import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Optional,
  Logger,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, Transaction } from 'sequelize';
import { PackingList } from '../models/packing-list.model';
import { PackingListStuffingGroup } from '../models/packing-list-stuffing-group.model';
import { PackingListNumberService } from './packing-list-number.service';
import { ExportInvoicesService } from '../../export-invoices/services/export-invoices.service';
import { SignatureProviderService } from '../../export-invoices/services/signature-provider.service';
import { CreatePackingListDto } from '../dto/create-packing-list.dto';
import { UpdatePackingListDto } from '../dto/update-packing-list.dto';
import { QueryPackingListDto } from '../dto/query-packing-list.dto';

import { SalesContractShipment } from '../../sales-contracts/models/sales-contract-shipment.model';
import { SalesContract } from '../../sales-contracts/models/sales-contract.model';
import { SalesContractItem } from '../../sales-contracts/models/sales-contract-item.model';
import { ShipmentStuffing } from '../../sales-contracts/models/shipment-stuffing.model';
import { StuffingExecutionGroup } from '../../sales-contracts/models/stuffing-execution-group.model';
import { StuffingExecutionGroupItem } from '../../sales-contracts/models/stuffing-execution-group-item.model';
import { PurchaseContract } from '../../purchase-contracts/models/purchase-contract.model';
import { Company } from '../../companies/models/company.model';
import { BusinessTransaction } from '../../system/models/business-transaction.model';
import { Partner } from '../../masters/partner/partner.model';
import {
  isBusinessReferenceSearch,
  resolveBusinessTransactionId,
} from '../../system/utils/business-reference-query.util';

@Injectable()
export class PackingListsService {
  private readonly logger = new Logger(PackingListsService.name);

  constructor(
    @InjectModel(PackingList)
    private readonly packingListModel: typeof PackingList,
    @InjectModel(SalesContractShipment)
    private readonly shipmentModel: typeof SalesContractShipment,
    @InjectModel(SalesContract)
    private readonly contractModel: typeof SalesContract,
    @InjectModel(ShipmentStuffing)
    private readonly stuffingModel: typeof ShipmentStuffing,
    private readonly exportInvoicesService: ExportInvoicesService,
    private readonly packingListNumberService: PackingListNumberService,
    private readonly signatureProvider: SignatureProviderService,
    @Optional()
    @InjectModel(StuffingExecutionGroup)
    private readonly stuffingGroupModel?: typeof StuffingExecutionGroup,
    @Optional()
    @InjectModel(StuffingExecutionGroupItem)
    private readonly stuffingGroupItemModel?: typeof StuffingExecutionGroupItem,
    @Optional()
    @InjectModel(PackingListStuffingGroup)
    private readonly packingListStuffingGroupModel?: typeof PackingListStuffingGroup,
  ) {}

  private hasValidPackingListRecord(pl: any): boolean {
    return Boolean(pl?.id);
  }

  private roundWeight(val: number): number {
    const num = Number(val || 0);
    return Number.isFinite(num) ? parseFloat(num.toFixed(3)) : 0;
  }

  private extractStuffingWeights(
    stuffingRecords: any[],
    fallbackQuantityMt: number,
    stuffingGroup?: StuffingExecutionGroup | null,
  ): {
    netWeight: number;
    grossWeight: number;
    containerDetails: Array<{
      containerNo: string;
      containerSize: string;
      sealNo: string;
      tareWeight: number;
      grossWeight: number;
      netWeight: number;
    }>;
  } {
    const containerDetails: Array<{
      containerNo: string;
      containerSize: string;
      sealNo: string;
      tareWeight: number;
      grossWeight: number;
      netWeight: number;
    }> = [];

    let sumStuffingNet = 0;
    let sumStuffingGross = 0;
    let sumStuffingActual = 0;
    let sumContainerNet = 0;
    let sumContainerGross = 0;

    for (const st of stuffingRecords) {
      if (!st) continue;
      const stNet = Number(st.netWeight || 0);
      const stGross = Number(st.grossWeight || 0);
      const stActual = Number(st.actualLoadingWeight || 0);
      if (stNet > 0) sumStuffingNet += stNet;
      if (stGross > 0) sumStuffingGross += stGross;
      if (stActual > 0) sumStuffingActual += stActual;

      if (Array.isArray(st.containers)) {
        for (const c of st.containers) {
          const cNo = String(c?.containerNo || '').trim();
          const cNet = Number(c?.netWeight || 0);
          const cGross = Number(c?.grossWeight || 0);
          const cTare = Number(c?.tareWeight || 0);
          if (cNet > 0) sumContainerNet += cNet;
          if (cGross > 0) sumContainerGross += cGross;
          if (cNo || cNet > 0 || cGross > 0 || c?.sealNo) {
            containerDetails.push({
              containerNo: cNo,
              containerSize: String(c?.containerSize || '').trim(),
              sealNo: String(c?.sealNo || '').trim(),
              tareWeight: this.roundWeight(cTare),
              grossWeight: this.roundWeight(cGross),
              netWeight: this.roundWeight(cNet),
            });
          }
        }
      }
    }

    const grpNet = Number((stuffingGroup as any)?.combinedNetWeight || 0);
    const grpGross = Number((stuffingGroup as any)?.combinedGrossWeight || 0);

    const netWeight = this.roundWeight(
      grpNet > 0
        ? grpNet
        : sumStuffingNet > 0
          ? sumStuffingNet
          : sumContainerNet > 0
            ? sumContainerNet
            : sumStuffingActual > 0
              ? sumStuffingActual
              : fallbackQuantityMt,
    );

    const grossWeight = this.roundWeight(
      grpGross > 0
        ? grpGross
        : sumStuffingGross > 0
          ? sumStuffingGross
          : sumContainerGross > 0
            ? sumContainerGross
            : netWeight,
    );

    return { netWeight, grossWeight, containerDetails };
  }

  private summarizePackagesText(goodsItems: any[]): string {
    let totalBags = 0;
    let foundBagCount = false;
    for (const item of goodsItems || []) {
      const text = String(item?.noAndKindOfPackages || '').trim();
      const match = text.match(/(\d+)\s+BAGS?\b/i);
      if (match) {
        totalBags += Number(match[1]);
        foundBagCount = true;
      }
    }
    if (foundBagCount && totalBags > 0) {
      return `${totalBags} BAGS`;
    }
    const firstPkg = String(goodsItems?.[0]?.noAndKindOfPackages || '')
      .split('\n')[0]
      .trim();
    return firstPkg || `${(goodsItems || []).length} ITEM(S)`;
  }

  private async transformInvoiceInitToPackingList(
    basePayload: any,
    stuffingRecords: any[],
    stuffingGroup?: StuffingExecutionGroup | null,
  ) {
    const companyId = basePayload?.companyId ?? null;
    const exportCommercialCode =
      basePayload?.exportCommercialCode ||
      basePayload?.sellerOrderNo ||
      'SC000000';
    const nextNumberInfo = await this.packingListNumberService.previewNextNumber(
      companyId,
      exportCommercialCode,
    );

    const totalQty = this.roundWeight(
      Number(basePayload?.totalQuantity || 0) ||
        (basePayload?.goodsItems || []).reduce(
          (acc: number, it: any) => acc + Number(it?.quantity || 0),
          0,
        ),
    );

    const { netWeight: resolvedTotalNet, grossWeight: resolvedTotalGross, containerDetails } =
      this.extractStuffingWeights(stuffingRecords, totalQty, stuffingGroup);

    const stuffingByShipmentId = new Map<number, any>();
    for (const st of stuffingRecords) {
      if (st?.shipmentId) {
        stuffingByShipmentId.set(Number(st.shipmentId), st);
      }
    }

    const baseItems: any[] = Array.isArray(basePayload?.goodsItems)
      ? basePayload.goodsItems
      : [];

    let remainingNet = resolvedTotalNet;
    let remainingGross = resolvedTotalGross;

    const goodsItems = baseItems.map((item: any, idx: number) => {
      const qty = this.roundWeight(Number(item?.quantity || 0));
      let itemNet = 0;
      let itemGross = 0;

      if (baseItems.length === 1) {
        itemNet = resolvedTotalNet;
        itemGross = resolvedTotalGross;
      } else {
        const refCount = Array.isArray(item?.shipmentReferences)
          ? item.shipmentReferences.length
          : 0;
        const singleSt =
          refCount <= 1 && item?.shipmentId
            ? stuffingByShipmentId.get(Number(item.shipmentId))
            : null;

        if (singleSt && Number(singleSt.netWeight || 0) > 0 && idx < baseItems.length - 1) {
          itemNet = this.roundWeight(Number(singleSt.netWeight));
          itemGross = this.roundWeight(
            Number(singleSt.grossWeight || 0) > 0
              ? Number(singleSt.grossWeight)
              : itemNet,
          );
          remainingNet = this.roundWeight(Math.max(0, remainingNet - itemNet));
          remainingGross = this.roundWeight(
            Math.max(0, remainingGross - itemGross),
          );
        } else if (idx === baseItems.length - 1) {
          itemNet = this.roundWeight(Math.max(0, remainingNet));
          itemGross = this.roundWeight(Math.max(0, remainingGross));
        } else {
          const share = totalQty > 0 ? qty / totalQty : 1 / baseItems.length;
          itemNet = this.roundWeight(resolvedTotalNet * share);
          itemGross = this.roundWeight(resolvedTotalGross * share);
          remainingNet = this.roundWeight(Math.max(0, remainingNet - itemNet));
          remainingGross = this.roundWeight(
            Math.max(0, remainingGross - itemGross),
          );
        }
      }

      const { rate: _omitRate, amount: _omitAmount, ...restItem } = item;
      return {
        ...restItem,
        quantity: qty,
        quantityUnit: item?.quantityUnit || 'MT',
        netWeight: itemNet,
        grossWeight: itemGross,
      };
    });

    const totalNetWeight = this.roundWeight(
      goodsItems.reduce((acc, it) => acc + Number(it.netWeight || 0), 0),
    );
    const totalGrossWeight = this.roundWeight(
      goodsItems.reduce((acc, it) => acc + Number(it.grossWeight || 0), 0),
    );
    const totalPackages = this.summarizePackagesText(goodsItems);
    const today = new Date().toISOString().split('T')[0];

    const {
      invoiceNumber: _omitInvNo,
      invoiceDate: _omitInvDate,
      totalAmount: _omitTotalAmt,
      amountChargeable: _omitAmtChg,
      amountInWords: _omitAmtWords,
      bankKey: _omitBankKey,
      bankDetails: _omitBankDetails,
      ...restBase
    } = basePayload || {};

    return {
      ...restBase,
      packingListNumber: nextNumberInfo.packingListNumber,
      sequenceNumber: nextNumberInfo.sequenceNumber,
      isManualFirstSequence: nextNumberInfo.isManualFirstSequence,
      exportCommercialCode,
      packingListDate: today,
      status: 'Draft',
      goodsItems,
      totalQuantity: totalQty,
      totalNetWeight,
      totalGrossWeight,
      totalPackages,
      metadata: {
        ...(basePayload?.metadata || {}),
        ...(containerDetails.length > 0 ? { containerDetails } : {}),
      },
    };
  }

  private async findExistingPackingListForStuffingGroup(
    stuffingGroupId?: number | null,
    transaction?: Transaction,
  ): Promise<PackingList | null> {
    if (
      !stuffingGroupId ||
      !this.packingListStuffingGroupModel ||
      typeof this.packingListStuffingGroupModel.findAll !== 'function' ||
      typeof this.packingListModel?.findByPk !== 'function'
    ) {
      return null;
    }

    const links = await this.packingListStuffingGroupModel.findAll({
      where: { stuffingGroupId: Number(stuffingGroupId) },
      order: [['id', 'ASC']],
      ...(transaction ? { transaction } : {}),
    });
    for (const link of links || []) {
      const plId = Number((link as any)?.packingListId);
      if (!plId) continue;
      const existing = await this.packingListModel.findByPk(
        plId,
        transaction ? { transaction } : undefined,
      );
      if (existing && this.hasValidPackingListRecord(existing)) {
        return existing;
      }
    }
    return null;
  }

  private async findActivePackingListsForTargets(params: {
    shipmentIds?: number[];
    stuffingIds?: number[];
    stuffingGroupIds?: number[];
    transaction?: Transaction;
  }): Promise<PackingList[]> {
    const shipmentIds = Array.from(
      new Set((params.shipmentIds || []).map(Number).filter((id) => id > 0)),
    );
    const stuffingIds = Array.from(
      new Set((params.stuffingIds || []).map(Number).filter((id) => id > 0)),
    );
    const stuffingGroupIds = Array.from(
      new Set(
        (params.stuffingGroupIds || []).map(Number).filter((id) => id > 0),
      ),
    );
    const txOpt = params.transaction ? { transaction: params.transaction } : {};
    const foundById = new Map<number, PackingList>();

    const collectPackingList = (pl: any) => {
      if (this.hasValidPackingListRecord(pl) && !foundById.has(Number(pl.id))) {
        foundById.set(Number(pl.id), pl);
      }
    };

    for (const gId of stuffingGroupIds) {
      const grpPl = await this.findExistingPackingListForStuffingGroup(
        gId,
        params.transaction,
      );
      if (grpPl) collectPackingList(grpPl);
    }

    const seq = (this.packingListModel as any)?.sequelize;
    if (seq && typeof seq.query === 'function') {
      if (shipmentIds.length > 0) {
        const [groupRows]: any = await seq.query(
          `SELECT pl.*
           FROM packing_list_stuffing_groups plsg
           INNER JOIN packing_lists pl ON pl.id = plsg.packing_list_id
           WHERE jsonb_typeof(plsg.shipment_ids) = 'array'
             AND EXISTS (
               SELECT 1
               FROM jsonb_array_elements_text(plsg.shipment_ids) AS elem(val)
               WHERE elem.val ~ '^[0-9]+$' AND elem.val::int IN (:shipmentIds)
             )
           ORDER BY pl.id ASC`,
          { replacements: { shipmentIds }, ...txOpt },
        );
        for (const r of Array.isArray(groupRows) ? groupRows : []) {
          collectPackingList({
            ...r,
            packingListNumber: r.packing_list_number ?? r.packingListNumber,
            shipmentId: r.shipment_id ?? r.shipmentId,
          });
        }

        const [directRows]: any = await seq.query(
          `SELECT *
           FROM packing_lists
           WHERE shipment_id IN (:shipmentIds)
           ORDER BY id ASC`,
          { replacements: { shipmentIds }, ...txOpt },
        );
        for (const r of Array.isArray(directRows) ? directRows : []) {
          collectPackingList({
            ...r,
            packingListNumber: r.packing_list_number ?? r.packingListNumber,
            shipmentId: r.shipment_id ?? r.shipmentId,
          });
        }
      }

      if (stuffingIds.length > 0) {
        const [stRows]: any = await seq.query(
          `SELECT *
           FROM packing_lists
           WHERE jsonb_typeof(metadata->'stuffingIds') = 'array'
             AND EXISTS (
               SELECT 1
               FROM jsonb_array_elements_text(metadata->'stuffingIds') AS elem(val)
               WHERE elem.val ~ '^[0-9]+$' AND elem.val::int IN (:stuffingIds)
             )
           ORDER BY id ASC`,
          { replacements: { stuffingIds }, ...txOpt },
        );
        for (const r of Array.isArray(stRows) ? stRows : []) {
          collectPackingList({
            ...r,
            packingListNumber: r.packing_list_number ?? r.packingListNumber,
            shipmentId: r.shipment_id ?? r.shipmentId,
          });
        }
      }

      return Array.from(foundById.values());
    }

    // Fallback for unit tests with mocked Sequelize models
    if (
      shipmentIds.length > 0 &&
      typeof this.packingListModel?.findAll === 'function'
    ) {
      const directPls = await this.packingListModel.findAll({
        where: { shipmentId: { [Op.in]: shipmentIds } },
        ...txOpt,
      });
      for (const pl of directPls || []) {
        collectPackingList(pl);
      }
    }

    if (
      (shipmentIds.length > 0 || stuffingIds.length > 0) &&
      this.packingListStuffingGroupModel &&
      typeof this.packingListStuffingGroupModel.findAll === 'function'
    ) {
      const allGroupLinks = await this.packingListStuffingGroupModel.findAll(
        txOpt,
      );
      for (const link of allGroupLinks || []) {
        const linkShipments: number[] = Array.isArray((link as any).shipmentIds)
          ? (link as any).shipmentIds.map(Number)
          : [];
        const overlapsShipment = linkShipments.some((sId) =>
          shipmentIds.includes(sId),
        );
        const matchesGroup = stuffingGroupIds.includes(
          Number((link as any).stuffingGroupId),
        );
        if (!overlapsShipment && !matchesGroup) continue;
        const pl =
          (link as any).packingList ||
          (typeof this.packingListModel?.findByPk === 'function'
            ? await this.packingListModel.findByPk(
                Number((link as any).packingListId),
                txOpt,
              )
            : null);
        if (pl) collectPackingList(pl);
      }
    }

    return Array.from(foundById.values());
  }

  /**
   * Initializes Packing List data from a single shipment by reusing ExportInvoicesService
   * mapping and enriching with stuffing weights & container details.
   */
  async initFromShipment(
    shipmentId: number,
    user?: any,
    options?: { forRegenerate?: boolean },
  ) {
    if (!options?.forRegenerate) {
      const existingPls = await this.findActivePackingListsForTargets({
        shipmentIds: [shipmentId],
      });
      if (existingPls.length > 0) {
        return {
          existingPackingListId: existingPls[0].id,
          existingPackingListNumber: existingPls[0].packingListNumber,
          shipmentId,
        };
      }
    }

    const basePayload = await this.exportInvoicesService.initFromShipment(
      shipmentId,
      user,
    );

    let stuffing: ShipmentStuffing | null = null;
    if (typeof this.stuffingModel?.findOne === 'function') {
      stuffing = await this.stuffingModel.findOne({
        where: { shipmentId },
      });
    }

    return this.transformInvoiceInitToPackingList(
      basePayload,
      stuffing ? [stuffing] : [],
      null,
    );
  }

  async initFromStuffingGroup(
    stuffingGroupId: number,
    user?: any,
    options?: { forRegenerate?: boolean },
  ) {
    if (
      !this.stuffingGroupModel ||
      typeof this.stuffingGroupModel.findByPk !== 'function'
    ) {
      throw new BadRequestException(
        'Stuffing execution grouping is not available.',
      );
    }

    const group = await this.stuffingGroupModel.findByPk(stuffingGroupId, {
      include: [
        {
          model: StuffingExecutionGroupItem,
          as: 'items',
          required: false,
          include: [
            {
              model: SalesContractShipment,
              as: 'shipment',
              required: false,
              include: this.exportInvoicesService.shipmentIncludeTree(),
            },
            {
              model: ShipmentStuffing,
              as: 'shipmentStuffing',
              required: false,
            },
          ],
        },
      ],
    });

    if (!group) {
      throw new NotFoundException(
        `Stuffing Execution Group #${stuffingGroupId} not found`,
      );
    }

    const orderedItems = (group.items || [])
      .slice()
      .sort(
        (a: any, b: any) =>
          Number(a.sequenceOrder || 0) - Number(b.sequenceOrder || 0),
      );
    const orderedShipments = orderedItems
      .map((it: any) => it.shipment)
      .filter(Boolean);

    if (orderedShipments.length === 0) {
      throw new BadRequestException(
        `Stuffing Execution Group #${stuffingGroupId} has no linked shipments`,
      );
    }

    if (orderedShipments.length === 1) {
      return this.initFromShipment(orderedShipments[0].id, user, options);
    }

    if (!options?.forRegenerate) {
      const existingPl = await this.findExistingPackingListForStuffingGroup(
        Number(group.id || stuffingGroupId),
      );
      if (existingPl) {
        return {
          existingPackingListId: existingPl.id,
          existingPackingListNumber: existingPl.packingListNumber,
          isMultiShipment: true,
          stuffingGroupId: Number(group.id || stuffingGroupId),
          stuffingGroupReference: group.groupReference || null,
        };
      }
    }

    const stuffingByShipmentId = new Map<number, ShipmentStuffing>();
    for (const item of orderedItems as any[]) {
      const s = item.shipment;
      const st = item.shipmentStuffing || s?.stuffingExecution || null;
      if (s?.id && st) {
        stuffingByShipmentId.set(Number(s.id), st);
      }
    }

    const basePayload =
      await this.exportInvoicesService.buildCombinedInitPayload(
        orderedShipments,
        stuffingByShipmentId,
        user,
        group,
      );

    return this.transformInvoiceInitToPackingList(
      basePayload,
      Array.from(stuffingByShipmentId.values()),
      group,
    );
  }

  async initFromMultiShipments(
    rawShipmentIds: string | number[],
    user?: any,
    options?: { forRegenerate?: boolean },
  ) {
    const shipmentIds = this.exportInvoicesService.parseIdList(
      rawShipmentIds,
      'shipment',
      false,
    );

    if (shipmentIds.length === 0) {
      throw new BadRequestException(
        'At least one valid shipmentId is required to initialize packing list.',
      );
    }

    if (shipmentIds.length === 1) {
      return this.initFromShipment(shipmentIds[0], user, options);
    }

    const shipments = await this.shipmentModel.findAll({
      where: { id: { [Op.in]: shipmentIds } },
      include: this.exportInvoicesService.shipmentIncludeTree(),
    });

    const byId = new Map<number, SalesContractShipment>(
      shipments.map((s) => [Number(s.id), s]),
    );
    const orderedShipments = shipmentIds
      .map((id) => byId.get(id))
      .filter((s): s is SalesContractShipment => Boolean(s));

    if (orderedShipments.length !== shipmentIds.length) {
      const missingId = shipmentIds.find((id) => !byId.has(id));
      throw new NotFoundException(`Shipment #${missingId} not found`);
    }

    let matchedGroup: StuffingExecutionGroup | null = null;
    if (
      this.stuffingGroupItemModel &&
      this.stuffingGroupModel &&
      typeof this.stuffingGroupItemModel.findAll === 'function'
    ) {
      try {
        const groupItems = await this.stuffingGroupItemModel.findAll({
          where: { shipmentId: { [Op.in]: shipmentIds } },
        });
        const gIds = Array.from(
          new Set(
            (groupItems || [])
              .map((gi: any) => Number(gi.stuffingGroupId))
              .filter((id) => Number.isSafeInteger(id) && id > 0),
          ),
        );
        if (gIds.length === 1 && groupItems.length === shipmentIds.length) {
          matchedGroup = await this.stuffingGroupModel.findByPk(gIds[0]);
        }
      } catch (e) {
        this.logger.warn(
          `Could not resolve StuffingExecutionGroup for shipments: ${e.message}`,
        );
      }
    }

    if (!options?.forRegenerate) {
      if (matchedGroup?.id) {
        const existingPl = await this.findExistingPackingListForStuffingGroup(
          matchedGroup.id,
        );
        if (existingPl) {
          return {
            existingPackingListId: existingPl.id,
            existingPackingListNumber: existingPl.packingListNumber,
            isMultiShipment: true,
            stuffingGroupId: matchedGroup.id,
            stuffingGroupReference: matchedGroup.groupReference || null,
          };
        }
      } else {
        const activePls = await this.findActivePackingListsForTargets({
          shipmentIds,
        });
        if (activePls.length > 0) {
          throw new BadRequestException(
            `Packing List (${activePls[0].packingListNumber}) has already been generated for one or more selected shipments.`,
          );
        }
      }
    }

    const stuffingByShipmentId = new Map<number, ShipmentStuffing>();
    for (const s of orderedShipments) {
      if (s.stuffingExecution) {
        stuffingByShipmentId.set(Number(s.id), s.stuffingExecution);
      }
    }
    if (stuffingByShipmentId.size < orderedShipments.length) {
      const extraStuffings = await this.stuffingModel.findAll({
        where: { shipmentId: { [Op.in]: shipmentIds } },
      });
      for (const st of extraStuffings || []) {
        if (!stuffingByShipmentId.has(Number(st.shipmentId))) {
          stuffingByShipmentId.set(Number(st.shipmentId), st);
        }
      }
    }

    const basePayload =
      await this.exportInvoicesService.buildCombinedInitPayload(
        orderedShipments,
        stuffingByShipmentId,
        user,
        matchedGroup,
      );

    return this.transformInvoiceInitToPackingList(
      basePayload,
      Array.from(stuffingByShipmentId.values()),
      matchedGroup,
    );
  }

  async initFromMultiStuffings(
    rawStuffingIds: string | number[],
    user?: any,
    options?: { forRegenerate?: boolean },
  ) {
    const stuffingIds = this.exportInvoicesService.parseIdList(
      rawStuffingIds,
      'stuffing',
      false,
    );
    if (stuffingIds.length === 0) {
      throw new BadRequestException(
        'At least one valid stuffingId is required to initialize packing list.',
      );
    }

    if (
      !this.stuffingModel ||
      typeof this.stuffingModel.findAll !== 'function'
    ) {
      throw new BadRequestException(
        'Stuffing execution repository is not available.',
      );
    }

    const fetchedStuffings = await this.stuffingModel.findAll({
      where: { id: { [Op.in]: stuffingIds } },
    });
    const stuffingById = new Map<number, ShipmentStuffing>(
      (fetchedStuffings || []).map((st: any) => [Number(st.id), st]),
    );
    const orderedStuffings = stuffingIds
      .map((id) => stuffingById.get(id))
      .filter((st): st is ShipmentStuffing => Boolean(st));

    if (orderedStuffings.length !== stuffingIds.length) {
      const missingId = stuffingIds.find((id) => !stuffingById.has(id));
      throw new NotFoundException(`Stuffing execution #${missingId} not found`);
    }

    for (const st of orderedStuffings) {
      if (!this.exportInvoicesService.isStuffingCompleted(st)) {
        throw new BadRequestException(
          `Stuffing execution #${st.id} must be completed before generating a Packing List.`,
        );
      }
    }

    const shipmentIds = Array.from(
      new Set(
        orderedStuffings
          .map((st) => Number(st.shipmentId))
          .filter((id) => Number.isSafeInteger(id) && id > 0),
      ),
    );
    if (shipmentIds.length === 0) {
      throw new BadRequestException(
        'Selected stuffing execution records are not linked to valid shipments.',
      );
    }

    if (stuffingIds.length === 1 && shipmentIds.length === 1) {
      return this.initFromShipment(shipmentIds[0], user, options);
    }

    const shipments = await this.shipmentModel.findAll({
      where: { id: { [Op.in]: shipmentIds } },
      include: this.exportInvoicesService.shipmentIncludeTree(),
    });
    const shipmentById = new Map<number, SalesContractShipment>(
      (shipments || []).map((s) => [Number(s.id), s]),
    );
    const orderedShipments = shipmentIds
      .map((id) => shipmentById.get(id))
      .filter((s): s is SalesContractShipment => Boolean(s));

    if (orderedShipments.length !== shipmentIds.length) {
      const missingId = shipmentIds.find((id) => !shipmentById.has(id));
      throw new NotFoundException(`Shipment #${missingId} not found`);
    }

    for (const s of orderedShipments) {
      if (String(s.status || '').trim().toLowerCase() === 'cancelled') {
        throw new BadRequestException(
          `Cancelled shipment (${s.shipmentReference || `#${s.id}`}) cannot be included in Packing List.`,
        );
      }
    }

    let matchedGroup: StuffingExecutionGroup | null = null;
    if (
      this.stuffingGroupItemModel &&
      this.stuffingGroupModel &&
      typeof this.stuffingGroupItemModel.findAll === 'function'
    ) {
      try {
        const groupItems = await this.stuffingGroupItemModel.findAll({
          where: { shipmentId: { [Op.in]: shipmentIds } },
        });
        const gIds = Array.from(
          new Set(
            (groupItems || [])
              .map((gi: any) => Number(gi.stuffingGroupId))
              .filter((id) => Number.isSafeInteger(id) && id > 0),
          ),
        );
        if (gIds.length === 1 && groupItems.length === shipmentIds.length) {
          matchedGroup = await this.stuffingGroupModel.findByPk(gIds[0]);
        }
      } catch (e) {
        this.logger.warn(
          `Could not resolve StuffingExecutionGroup for stuffingIds: ${e.message}`,
        );
      }
    }

    if (!options?.forRegenerate) {
      const activePls = await this.findActivePackingListsForTargets({
        shipmentIds,
        stuffingIds,
        stuffingGroupIds: matchedGroup?.id ? [Number(matchedGroup.id)] : [],
      });
      if (activePls.length === 1 && matchedGroup?.id) {
        return {
          existingPackingListId: activePls[0].id,
          existingPackingListNumber: activePls[0].packingListNumber,
          isMultiShipment: true,
          stuffingIds,
          stuffingGroupId: matchedGroup.id,
          stuffingGroupReference: matchedGroup.groupReference || null,
        };
      }
      if (activePls.length > 0) {
        throw new BadRequestException(
          `Packing List (${activePls[0].packingListNumber}) has already been generated for one or more selected stuffing executions.`,
        );
      }
    }

    const stuffingByShipmentId = new Map<number, ShipmentStuffing>();
    for (const st of orderedStuffings) {
      stuffingByShipmentId.set(Number(st.shipmentId), st);
    }

    const basePayload =
      await this.exportInvoicesService.buildCombinedInitPayload(
        orderedShipments,
        stuffingByShipmentId,
        user,
        matchedGroup,
      );

    const transformed = await this.transformInvoiceInitToPackingList(
      basePayload,
      orderedStuffings,
      matchedGroup,
    );

    return {
      ...transformed,
      stuffingIds,
      ...(matchedGroup?.id
        ? { executionGroupIds: [Number(matchedGroup.id)] }
        : {}),
      metadata: {
        ...(transformed.metadata || {}),
        stuffingIds,
        ...(matchedGroup?.id
          ? { executionGroupIds: [Number(matchedGroup.id)] }
          : {}),
      },
    };
  }

  async initFromExecutionGroups(
    rawGroupIds: string | number[],
    user?: any,
    options?: { forRegenerate?: boolean },
  ) {
    const groupIds = this.exportInvoicesService.parseIdList(
      rawGroupIds,
      'executionGroup',
      false,
    );
    if (groupIds.length === 0) {
      throw new BadRequestException(
        'At least one valid executionGroupId is required to initialize packing list.',
      );
    }

    if (groupIds.length === 1) {
      return this.initFromStuffingGroup(groupIds[0], user, options);
    }

    if (
      !this.stuffingGroupModel ||
      typeof this.stuffingGroupModel.findAll !== 'function'
    ) {
      throw new BadRequestException(
        'Stuffing execution grouping is not available.',
      );
    }

    const groups = await this.stuffingGroupModel.findAll({
      where: { id: { [Op.in]: groupIds } },
      include: [
        {
          model: StuffingExecutionGroupItem,
          as: 'items',
          required: false,
          include: [
            {
              model: SalesContractShipment,
              as: 'shipment',
              required: false,
              include: this.exportInvoicesService.shipmentIncludeTree(),
            },
            {
              model: ShipmentStuffing,
              as: 'shipmentStuffing',
              required: false,
            },
          ],
        },
      ],
    });
    const groupById = new Map<number, StuffingExecutionGroup>(
      (groups || []).map((g: any) => [Number(g.id), g]),
    );
    const orderedGroups = groupIds
      .map((id) => groupById.get(id))
      .filter((g): g is StuffingExecutionGroup => Boolean(g));
    if (orderedGroups.length !== groupIds.length) {
      const missingId = groupIds.find((id) => !groupById.has(id));
      throw new NotFoundException(
        `Stuffing Execution Group #${missingId} not found`,
      );
    }

    const orderedShipments: SalesContractShipment[] = [];
    const seenShipmentIds = new Set<number>();
    const stuffingByShipmentId = new Map<number, ShipmentStuffing>();
    const stuffingIds: number[] = [];

    for (const group of orderedGroups) {
      const items = (group.items || [])
        .slice()
        .sort(
          (a: any, b: any) =>
            Number(a.sequenceOrder || 0) - Number(b.sequenceOrder || 0),
        );
      for (const it of items as any[]) {
        const sh = it.shipment;
        const st = it.shipmentStuffing || sh?.stuffingExecution || null;
        if (!sh || !sh.id || seenShipmentIds.has(Number(sh.id))) continue;
        seenShipmentIds.add(Number(sh.id));
        orderedShipments.push(sh);
        if (st) {
          stuffingByShipmentId.set(Number(sh.id), st);
          if (st.id) stuffingIds.push(Number(st.id));
        }
      }
    }

    if (orderedShipments.length === 0) {
      throw new BadRequestException(
        'Selected execution groups contain no linked shipments.',
      );
    }

    const shipmentIds = orderedShipments.map((s) => Number(s.id));
    if (!options?.forRegenerate) {
      const activePls = await this.findActivePackingListsForTargets({
        shipmentIds,
        stuffingIds,
        stuffingGroupIds: groupIds,
      });
      if (activePls.length > 0) {
        throw new BadRequestException(
          `Packing List (${activePls[0].packingListNumber}) has already been generated for one or more selected stuffing execution groups.`,
        );
      }
    }

    const basePayload =
      await this.exportInvoicesService.buildCombinedInitPayload(
        orderedShipments,
        stuffingByShipmentId,
        user,
        null,
      );

    const transformed = await this.transformInvoiceInitToPackingList(
      basePayload,
      Array.from(stuffingByShipmentId.values()),
      null,
    );

    return {
      ...transformed,
      stuffingIds,
      executionGroupIds: groupIds,
      metadata: {
        ...(transformed.metadata || {}),
        stuffingIds,
        executionGroupIds: groupIds,
      },
    };
  }

  /**
   * Creates and stores a new Packing List (or overwrites if overwrite=true)
   */
  async create(dto: CreatePackingListDto, user?: any) {
    const companyId = dto.companyId || (user?.companyId ?? null);

    let totalQty = 0;
    let totalNet = 0;
    let totalGross = 0;

    const goods = (dto.goodsItems || []).map((item) => {
      const q = this.roundWeight(Number(item.quantity || 0));
      const nw = this.roundWeight(
        item.netWeight !== undefined && item.netWeight !== null
          ? Number(item.netWeight)
          : q,
      );
      const gw = this.roundWeight(
        item.grossWeight !== undefined && item.grossWeight !== null
          ? Number(item.grossWeight)
          : nw,
      );
      totalQty += q;
      totalNet += nw;
      totalGross += gw;
      return {
        ...item,
        quantity: q,
        netWeight: nw,
        grossWeight: gw,
      };
    });

    const currency = (dto.currency || 'USD').toUpperCase();
    const finalTotalQty =
      dto.totalQuantity !== undefined
        ? this.roundWeight(Number(dto.totalQuantity))
        : this.roundWeight(totalQty);
    const finalTotalNet =
      dto.totalNetWeight !== undefined
        ? this.roundWeight(Number(dto.totalNetWeight))
        : this.roundWeight(totalNet);
    const finalTotalGross =
      dto.totalGrossWeight !== undefined
        ? this.roundWeight(Number(dto.totalGrossWeight))
        : this.roundWeight(totalGross);
    const totalPackages =
      dto.totalPackages || this.summarizePackagesText(goods);

    let contractNumber = dto.sellerOrderNo;
    let contractExportCommercialCode: string | null = null;
    let resolvedCountryOfOrigin = String(dto.countryOfOrigin || '').trim();
    if (
      dto.salesContractId &&
      typeof this.contractModel?.findByPk === 'function'
    ) {
      const sc = await this.contractModel.findByPk(dto.salesContractId, {
        include: [{ model: SalesContractItem, as: 'items' }],
      });
      if (sc) {
        if (!contractNumber) contractNumber = sc.contractNumber;
        if (sc.exportCommercialCode) {
          contractExportCommercialCode = sc.exportCommercialCode;
        }
        if (!resolvedCountryOfOrigin && Array.isArray((sc as any).items)) {
          const origins = (sc as any).items
            .map((it: any) => String(it?.origin || '').trim())
            .filter(Boolean)
            .map((o: string) => o.toUpperCase());
          resolvedCountryOfOrigin = Array.from(new Set(origins)).join(', ');
        }
      }
    }

    const requestedStuffingIds = this.exportInvoicesService.parseIdList(
      dto.stuffingIds,
      'stuffing',
      true,
    );
    const requestedExecutionGroupIds = this.exportInvoicesService.parseIdList(
      dto.executionGroupIds,
      'executionGroup',
      true,
    );
    const requestedShipmentIds = this.exportInvoicesService.parseIdList(
      dto.shipmentIds,
      'shipment',
      true,
    );

    const seqInstance = (this.packingListModel as any)?.sequelize;
    const runInTx = async <T>(
      fn: (transaction?: Transaction) => Promise<T>,
    ): Promise<T> => {
      if (seqInstance && typeof seqInstance.transaction === 'function') {
        return seqInstance.transaction(fn);
      }
      return fn(undefined);
    };

    return runInTx(async (transaction) => {
      const txFindOpts = transaction ? { transaction } : {};
      const txLockOpts = transaction
        ? { transaction, lock: transaction.LOCK.UPDATE }
        : {};

      let resolvedStuffingIds: number[] = [...requestedStuffingIds];
      let resolvedGroupShipmentIds: number[] = [...requestedShipmentIds];
      let orderedStuffingsFromReq: ShipmentStuffing[] = [];

      if (requestedStuffingIds.length > 0) {
        if (
          !this.stuffingModel ||
          typeof this.stuffingModel.findAll !== 'function'
        ) {
          throw new BadRequestException(
            'Stuffing execution repository is not available.',
          );
        }
        const stuffingRows = await this.stuffingModel.findAll({
          where: { id: { [Op.in]: requestedStuffingIds } },
          order: [['id', 'ASC']],
          ...txFindOpts,
        });
        const stuffingMap = new Map<number, ShipmentStuffing>(
          (stuffingRows || []).map((st: any) => [Number(st.id), st]),
        );
        orderedStuffingsFromReq = requestedStuffingIds
          .map((id) => stuffingMap.get(id))
          .filter((st): st is ShipmentStuffing => Boolean(st));
        if (orderedStuffingsFromReq.length !== requestedStuffingIds.length) {
          const missingId = requestedStuffingIds.find(
            (id) => !stuffingMap.has(id),
          );
          throw new NotFoundException(
            `Stuffing execution #${missingId} not found`,
          );
        }
        const shipmentIdsFromStuffings = orderedStuffingsFromReq
          .map((st) => Number(st.shipmentId))
          .filter((id) => Number.isSafeInteger(id) && id > 0);
        if (
          shipmentIdsFromStuffings.length !== orderedStuffingsFromReq.length
        ) {
          throw new BadRequestException(
            'One or more stuffing execution records have missing shipment references.',
          );
        }
        const distinctStuffingShipmentIds = Array.from(
          new Set(shipmentIdsFromStuffings),
        );
        if (
          resolvedGroupShipmentIds.length > 0 &&
          (resolvedGroupShipmentIds.length !==
            distinctStuffingShipmentIds.length ||
            !resolvedGroupShipmentIds.every((id) =>
              distinctStuffingShipmentIds.includes(id),
            ))
        ) {
          throw new BadRequestException(
            'Selected stuffingIds do not match shipmentIds.',
          );
        }
        resolvedGroupShipmentIds = distinctStuffingShipmentIds;
      }

      if (
        requestedExecutionGroupIds.length > 0 &&
        resolvedGroupShipmentIds.length === 0 &&
        this.stuffingGroupItemModel &&
        typeof this.stuffingGroupItemModel.findAll === 'function'
      ) {
        const grpItems = await this.stuffingGroupItemModel.findAll({
          where: { stuffingGroupId: { [Op.in]: requestedExecutionGroupIds } },
          order: [['sequenceOrder', 'ASC']],
          ...txFindOpts,
        });
        resolvedGroupShipmentIds = Array.from(
          new Set(
            (grpItems || [])
              .map((it: any) => Number(it.shipmentId))
              .filter((id) => Number.isSafeInteger(id) && id > 0),
          ),
        );
        if (resolvedStuffingIds.length === 0) {
          resolvedStuffingIds = Array.from(
            new Set(
              (grpItems || [])
                .map((it: any) => Number(it.shipmentStuffingId))
                .filter((id) => Number.isSafeInteger(id) && id > 0),
            ),
          );
        }
      }

      if (
        dto.stuffingGroupId &&
        resolvedGroupShipmentIds.length === 0 &&
        this.stuffingGroupItemModel &&
        typeof this.stuffingGroupItemModel.findAll === 'function'
      ) {
        const grpItems = await this.stuffingGroupItemModel.findAll({
          where: { stuffingGroupId: dto.stuffingGroupId },
          order: [['sequenceOrder', 'ASC']],
          ...txFindOpts,
        });
        resolvedGroupShipmentIds = (grpItems || [])
          .map((it: any) => Number(it.shipmentId))
          .filter((id) => Number.isSafeInteger(id) && id > 0);
      }

      const effectivePrimaryShipmentId =
        dto.shipmentId || resolvedGroupShipmentIds[0] || null;
      const isGroupedPackingList = Boolean(
        dto.stuffingGroupId ||
          resolvedGroupShipmentIds.length > 1 ||
          resolvedStuffingIds.length > 1 ||
          requestedExecutionGroupIds.length > 1,
      );

      const targetShipmentIdsForLock = Array.from(
        new Set(
          [
            ...resolvedGroupShipmentIds,
            ...(dto.shipmentId ? [Number(dto.shipmentId)] : []),
          ].filter((id) => Number.isSafeInteger(id) && id > 0),
        ),
      ).sort((a, b) => a - b);

      if (
        transaction &&
        targetShipmentIdsForLock.length > 0 &&
        typeof this.shipmentModel?.findAll === 'function'
      ) {
        await this.shipmentModel.findAll({
          where: { id: { [Op.in]: targetShipmentIdsForLock } },
          order: [['id', 'ASC']],
          ...txLockOpts,
        });
      }

      if (requestedStuffingIds.length > 0) {
        const sortedStIds = [...requestedStuffingIds].sort((a, b) => a - b);
        const lockedStuffings = await this.stuffingModel.findAll({
          where: { id: { [Op.in]: sortedStIds } },
          order: [['id', 'ASC']],
          ...txLockOpts,
        });
        const lockedStMap = new Map<number, ShipmentStuffing>(
          (lockedStuffings || []).map((st: any) => [Number(st.id), st]),
        );
        orderedStuffingsFromReq = requestedStuffingIds
          .map((id) => lockedStMap.get(id))
          .filter((st): st is ShipmentStuffing => Boolean(st));
        for (const st of orderedStuffingsFromReq) {
          if (!this.exportInvoicesService.isStuffingCompleted(st)) {
            throw new BadRequestException(
              `Stuffing execution #${st.id} must be completed before generating a Packing List.`,
            );
          }
        }
      } else if (
        transaction &&
        targetShipmentIdsForLock.length > 0 &&
        this.stuffingModel &&
        typeof this.stuffingModel.findAll === 'function'
      ) {
        const lockedStuffingsBySh = await this.stuffingModel.findAll({
          where: { shipmentId: { [Op.in]: targetShipmentIdsForLock } },
          order: [['id', 'ASC']],
          ...txLockOpts,
        });
        if (resolvedStuffingIds.length === 0) {
          resolvedStuffingIds = Array.from(
            new Set(
              (lockedStuffingsBySh || [])
                .map((st: any) => Number(st.id))
                .filter((id) => Number.isSafeInteger(id) && id > 0),
            ),
          );
        }
      }

      const stuffingGroupIdsToCheck = Array.from(
        new Set(
          [
            ...(dto.stuffingGroupId ? [Number(dto.stuffingGroupId)] : []),
            ...requestedExecutionGroupIds,
          ].filter((id) => Number.isSafeInteger(id) && id > 0),
        ),
      );

      let existingTargetToOverwrite: PackingList | null = null;

      if (dto.stuffingGroupId) {
        const existingGroupPl =
          await this.findExistingPackingListForStuffingGroup(
            dto.stuffingGroupId,
            transaction,
          );
        if (existingGroupPl) {
          if (dto.overwrite) {
            existingTargetToOverwrite = existingGroupPl;
          } else {
            throw new BadRequestException(
              `A combined Packing List (${existingGroupPl.packingListNumber}) already exists for Stuffing Execution Group #${dto.stuffingGroupId}.`,
            );
          }
        }
      }

      if (
        !existingTargetToOverwrite &&
        (targetShipmentIdsForLock.length > 0 ||
          resolvedStuffingIds.length > 0 ||
          stuffingGroupIdsToCheck.length > 0)
      ) {
        const activePls = await this.findActivePackingListsForTargets({
          shipmentIds: targetShipmentIdsForLock,
          stuffingIds: resolvedStuffingIds,
          stuffingGroupIds: stuffingGroupIdsToCheck,
          transaction,
        });
        if (activePls.length > 0) {
          if (dto.overwrite) {
            existingTargetToOverwrite = activePls[0];
          } else {
            throw new BadRequestException(
              `This stuffing execution has already been linked to Packing List ${activePls[0].packingListNumber}.`,
            );
          }
        }
      }

      let mappedShipmentReferences: string[] = Array.isArray(
        dto.metadata?.shipmentReferences,
      )
        ? dto.metadata.shipmentReferences
        : [];
      let businessRef = dto.metadata?.businessReference;

      let resolvedSalesContractId = dto.salesContractId || null;
      let resolvedContractNumber = contractNumber;

      if (isGroupedPackingList) {
        const shipmentIdsForValidation = Array.from(
          new Set(resolvedGroupShipmentIds),
        ).sort((a, b) => a - b);
        if (
          shipmentIdsForValidation.length > 0 &&
          typeof this.shipmentModel?.findAll === 'function'
        ) {
          const loadedShipments = await this.shipmentModel.findAll({
            where: { id: { [Op.in]: shipmentIdsForValidation } },
            include: this.exportInvoicesService.shipmentIncludeTree(),
            ...txFindOpts,
          });
          if (Array.isArray(loadedShipments)) {
            if (loadedShipments.length !== shipmentIdsForValidation.length) {
              const foundIds = new Set(
                loadedShipments.map((s: any) => Number(s.id)),
              );
              const missingSid = shipmentIdsForValidation.find(
                (id) => !foundIds.has(id),
              );
              throw new NotFoundException(`Shipment #${missingSid} not found`);
            }
            if (loadedShipments.length > 0) {
              for (const s of loadedShipments) {
                if (
                  String((s as any).status || '')
                    .trim()
                    .toLowerCase() === 'cancelled'
                ) {
                  throw new BadRequestException(
                    `Cancelled shipment (${(s as any).shipmentReference || `#${s.id}`}) cannot be included in Packing List.`,
                  );
                }
              }
              this.exportInvoicesService.assertCombinedInvoiceEligibility(
                loadedShipments,
              );
              const firstContractId = Number(
                loadedShipments[0].salesContractId ||
                  (loadedShipments[0] as any).salesContract?.id ||
                  0,
              );
              if (
                dto.salesContractId &&
                firstContractId &&
                Number(dto.salesContractId) !== firstContractId
              ) {
                throw new BadRequestException(
                  'Combined Packing List is allowed only for shipments belonging to the same Sales Contract.',
                );
              }
              if (!resolvedSalesContractId && firstContractId > 0) {
                resolvedSalesContractId = firstContractId;
              }
              const loadedContract = (loadedShipments[0] as any).salesContract;
              if (!resolvedContractNumber && loadedContract?.contractNumber) {
                resolvedContractNumber = loadedContract.contractNumber;
              }
              if (
                !contractExportCommercialCode &&
                loadedContract?.exportCommercialCode
              ) {
                contractExportCommercialCode =
                  loadedContract.exportCommercialCode;
              }
              if (resolvedStuffingIds.length === 0) {
                resolvedStuffingIds = Array.from(
                  new Set(
                    loadedShipments
                      .map((s: any) => Number(s.stuffingExecution?.id))
                      .filter((id) => Number.isSafeInteger(id) && id > 0),
                  ),
                );
              }
              const loadedById = new Map(
                loadedShipments.map((s: any) => [Number(s.id), s]),
              );
              const orderedForRefs = (
                resolvedGroupShipmentIds.length > 0
                  ? resolvedGroupShipmentIds
                  : shipmentIdsForValidation
              )
                .map((id) => loadedById.get(id))
                .filter(Boolean);
              if (mappedShipmentReferences.length === 0) {
                mappedShipmentReferences = orderedForRefs.map(
                  (s: any) => s.shipmentReference || `SHP-${s.id}`,
                );
              }
              if (!businessRef) {
                const refs = Array.from(
                  new Set(
                    orderedForRefs
                      .map(
                        (s: any) =>
                          s.businessTransaction?.businessReference ||
                          s.salesContract?.businessTransaction
                            ?.businessReference,
                      )
                      .filter(Boolean),
                  ),
                );
                if (refs.length > 0) {
                  businessRef = refs.join(', ');
                }
              }
            }
          }
        }
      }

      if (
        (!businessRef ||
          !contractExportCommercialCode ||
          !resolvedSalesContractId ||
          !resolvedContractNumber) &&
        effectivePrimaryShipmentId
      ) {
        try {
          const sh = await this.shipmentModel.findByPk(
            effectivePrimaryShipmentId,
            {
              include: [
                { model: BusinessTransaction, as: 'businessTransaction' },
                { model: SalesContract, as: 'salesContract', required: false },
              ],
              ...txFindOpts,
            },
          );
          if (!businessRef) {
            businessRef =
              sh?.businessTransaction?.businessReference ||
              sh?.shipmentReference;
          }
          if (!resolvedSalesContractId && sh?.salesContractId) {
            resolvedSalesContractId = sh.salesContractId;
          }
          if (
            !resolvedContractNumber &&
            (sh as any)?.salesContract?.contractNumber
          ) {
            resolvedContractNumber = (sh as any).salesContract.contractNumber;
          }
          if (
            !contractExportCommercialCode &&
            (sh as any)?.salesContract?.exportCommercialCode
          ) {
            contractExportCommercialCode = (sh as any).salesContract
              .exportCommercialCode;
          }
        } catch (e) {
          this.logger.warn(
            `Could not resolve businessReference for shipment #${effectivePrimaryShipmentId}: ${e.message}`,
          );
        }
      }

      if (
        (!businessRef ||
          !contractExportCommercialCode ||
          !resolvedContractNumber) &&
        resolvedSalesContractId
      ) {
        try {
          const sc = await this.contractModel.findByPk(
            resolvedSalesContractId,
            {
              include: [
                { model: BusinessTransaction, as: 'businessTransaction' },
              ],
              ...txFindOpts,
            },
          );
          if (!businessRef) {
            businessRef = sc?.businessTransaction?.businessReference;
          }
          if (!resolvedContractNumber && sc?.contractNumber) {
            resolvedContractNumber = sc.contractNumber;
          }
          if (!contractExportCommercialCode && sc?.exportCommercialCode) {
            contractExportCommercialCode = sc.exportCommercialCode;
          }
        } catch (e) {
          this.logger.warn(
            `Could not resolve businessReference for contract #${resolvedSalesContractId}: ${e.message}`,
          );
        }
      }

      if (effectivePrimaryShipmentId) {
        const primaryShipment = await this.shipmentModel.findByPk(
          effectivePrimaryShipmentId,
          txFindOpts,
        );
        if (!primaryShipment) {
          throw new NotFoundException(
            `Shipment #${effectivePrimaryShipmentId} not found`,
          );
        }
        const shipmentContractId = Number(primaryShipment.salesContractId || 0);
        if (
          (dto.salesContractId &&
            shipmentContractId !== Number(dto.salesContractId)) ||
          (resolvedSalesContractId &&
            shipmentContractId !== Number(resolvedSalesContractId))
        ) {
          throw new BadRequestException(
            'Packing List Sales Contract must match the linked shipment.',
          );
        }
        resolvedSalesContractId = shipmentContractId || null;
      }

      const resolvedMetadata = {
        ...(dto.metadata || {}),
        ...(businessRef ? { businessReference: businessRef } : {}),
        ...(dto.placeOfReceiptByPreCarrier
          ? { placeOfReceiptByPreCarrier: dto.placeOfReceiptByPreCarrier }
          : {}),
        ...(isGroupedPackingList
          ? {
              isMultiShipment: true,
              ...(dto.stuffingGroupId
                ? { stuffingGroupId: dto.stuffingGroupId }
                : {}),
              ...(resolvedStuffingIds.length > 0
                ? { stuffingIds: resolvedStuffingIds }
                : {}),
              ...(requestedExecutionGroupIds.length > 0
                ? { executionGroupIds: requestedExecutionGroupIds }
                : {}),
              ...(resolvedGroupShipmentIds.length > 0
                ? { shipmentIds: resolvedGroupShipmentIds }
                : {}),
              ...(mappedShipmentReferences.length > 0
                ? { shipmentReferences: mappedShipmentReferences }
                : {}),
            }
          : {}),
      };

      // Overwrite existing Packing List cleanly if overwrite=true
      if (existingTargetToOverwrite) {
        const targetRecord =
          typeof existingTargetToOverwrite.update === 'function'
            ? existingTargetToOverwrite
            : await this.packingListModel.findByPk(
                existingTargetToOverwrite.id,
                txFindOpts,
              );
        if (targetRecord && typeof targetRecord.update === 'function') {
          await targetRecord.update(
            {
              purchaseContractId:
                dto.purchaseContractId ?? targetRecord.purchaseContractId,
              packingListDate:
                dto.packingListDate ||
                targetRecord.packingListDate ||
                new Date().toISOString().split('T')[0],
              status: dto.status || targetRecord.status || 'Draft',
              exporterRef:
                dto.exporterRef ||
                targetRecord.exporterRef ||
                'I.E.C. NO.0307027422',
              sellerOrderNo:
                dto.sellerOrderNo ||
                resolvedContractNumber ||
                targetRecord.sellerOrderNo,
              sellerOrderDate:
                dto.sellerOrderDate ?? targetRecord.sellerOrderDate,
              otherRef: dto.otherRef ?? targetRecord.otherRef,
              buyerOrderNo: dto.buyerOrderNo ?? targetRecord.buyerOrderNo,
              buyerOrderDate: dto.buyerOrderDate ?? targetRecord.buyerOrderDate,
              sellerDetails: dto.sellerDetails ?? targetRecord.sellerDetails,
              consigneeDetails:
                dto.consigneeDetails ?? targetRecord.consigneeDetails,
              notifyPartyDetails:
                dto.notifyPartyDetails ?? targetRecord.notifyPartyDetails,
              buyerOtherThanConsignee:
                dto.buyerOtherThanConsignee ??
                targetRecord.buyerOtherThanConsignee,
              countryOfOrigin:
                resolvedCountryOfOrigin || targetRecord.countryOfOrigin || null,
              countryOfFinalDestination:
                dto.countryOfFinalDestination ??
                targetRecord.countryOfFinalDestination,
              termsOfDeliveryPayment:
                dto.termsOfDeliveryPayment ??
                targetRecord.termsOfDeliveryPayment,
              carriageBy: dto.carriageBy || targetRecord.carriageBy || 'ROAD',
              placeOfLoading:
                dto.placeOfLoading ?? targetRecord.placeOfLoading,
              placeOfUnloading:
                dto.placeOfUnloading ?? targetRecord.placeOfUnloading,
              finalDestination:
                dto.finalDestination ?? targetRecord.finalDestination,
              truckNumbers: dto.truckNumbers ?? targetRecord.truckNumbers,
              containerNumbers:
                dto.containerNumbers ?? targetRecord.containerNumbers,
              goodsItems: goods,
              currency,
              totalQuantity: finalTotalQty,
              totalNetWeight: finalTotalNet,
              totalGrossWeight: finalTotalGross,
              totalPackages,
              declaration:
                dto.declaration ||
                targetRecord.declaration ||
                (resolvedCountryOfOrigin
                  ? `WE HEREBY CERTIFY THAT THE GOODS SUPPLIED ARE OF 100% ${resolvedCountryOfOrigin.toUpperCase()} ORIGIN.`
                  : null),
              signatureUrl: dto.signatureUrl ?? targetRecord.signatureUrl,
              stampUrl: dto.stampUrl ?? targetRecord.stampUrl,
              signatoryName: dto.signatoryName ?? targetRecord.signatoryName,
              signatoryDesignation:
                dto.signatoryDesignation ?? targetRecord.signatoryDesignation,
              remarks: dto.remarks ?? targetRecord.remarks,
              metadata: {
                ...(targetRecord.metadata || {}),
                ...resolvedMetadata,
              },
              updatedBy: user?.id || targetRecord.updatedBy,
            },
            txFindOpts,
          );
          return this.findOne(targetRecord.id, user);
        }
      }

      // Allocate packing list number & sequence AFTER lock and duplicate checks
      const resolvedCode = this.exportInvoicesService.resolveExportCommercialCode(
        {
          exportCommercialCode: contractExportCommercialCode,
          contractNumber: resolvedContractNumber,
        },
        resolvedContractNumber,
      );
      let packingListNumber = dto.packingListNumber;
      let sequenceNumber = dto.sequenceNumber || 0;

      if (!packingListNumber) {
        const consumed = await this.packingListNumberService.consumeNextNumber(
          companyId,
          resolvedCode,
          dto.sequenceNumber,
          transaction,
        );
        packingListNumber = consumed.packingListNumber;
        sequenceNumber = consumed.sequenceNumber;
      } else if (dto.sequenceNumber) {
        await this.packingListNumberService.consumeNextNumber(
          companyId,
          resolvedCode,
          dto.sequenceNumber,
          transaction,
        );
      }

      const created = await this.packingListModel.create(
        {
          companyId,
          salesContractId: resolvedSalesContractId || null,
          shipmentId: effectivePrimaryShipmentId,
          purchaseContractId: dto.purchaseContractId || null,
          packingListNumber,
          sequenceNumber,
          packingListDate:
            dto.packingListDate || new Date().toISOString().split('T')[0],
          status: dto.status || 'Draft',
          exporterRef: dto.exporterRef || 'I.E.C. NO.0307027422',
          sellerOrderNo: dto.sellerOrderNo || resolvedContractNumber || null,
          sellerOrderDate: dto.sellerOrderDate || null,
          otherRef: dto.otherRef || null,
          buyerOrderNo: dto.buyerOrderNo || null,
          buyerOrderDate: dto.buyerOrderDate || null,
          sellerDetails: dto.sellerDetails || null,
          consigneeDetails: dto.consigneeDetails || null,
          notifyPartyDetails: dto.notifyPartyDetails || null,
          buyerOtherThanConsignee: dto.buyerOtherThanConsignee || null,
          countryOfOrigin: resolvedCountryOfOrigin || null,
          countryOfFinalDestination: dto.countryOfFinalDestination || '',
          termsOfDeliveryPayment: dto.termsOfDeliveryPayment || '',
          carriageBy: dto.carriageBy || 'ROAD',
          placeOfLoading: dto.placeOfLoading || '',
          placeOfUnloading: dto.placeOfUnloading || '',
          finalDestination: dto.finalDestination || '',
          truckNumbers: dto.truckNumbers || [],
          containerNumbers: dto.containerNumbers || [],
          goodsItems: goods,
          currency,
          totalQuantity: finalTotalQty,
          totalNetWeight: finalTotalNet,
          totalGrossWeight: finalTotalGross,
          totalPackages,
          declaration:
            dto.declaration ||
            (resolvedCountryOfOrigin
              ? `WE HEREBY CERTIFY THAT THE GOODS SUPPLIED ARE OF 100% ${resolvedCountryOfOrigin.toUpperCase()} ORIGIN.`
              : null),
          signatureUrl: dto.signatureUrl || null,
          stampUrl: dto.stampUrl || null,
          signatoryName: dto.signatoryName || null,
          signatoryDesignation: dto.signatoryDesignation || null,
          remarks: dto.remarks || null,
          metadata: resolvedMetadata,
          createdBy: user?.id || null,
          updatedBy: user?.id || null,
        } as any,
        txFindOpts,
      );

      if (
        isGroupedPackingList &&
        this.packingListStuffingGroupModel &&
        typeof this.packingListStuffingGroupModel.create === 'function'
      ) {
        const groupLinkPayload = {
          packingListId: created.id,
          stuffingGroupId: dto.stuffingGroupId || null,
          shipmentIds: resolvedGroupShipmentIds,
        };
        if (transaction) {
          await this.packingListStuffingGroupModel.create(
            groupLinkPayload as any,
            txFindOpts,
          );
        } else {
          await this.packingListStuffingGroupModel.create(
            groupLinkPayload as any,
          );
        }
      }

      return created;
    });
  }

  /**
   * Generates a Packing List directly from ERP / Stuffing targets (supports overwrite).
   */
  async generate(dto: CreatePackingListDto, user?: any) {
    let initData: any = null;
    const opts = { forRegenerate: Boolean(dto.overwrite) };

    if (dto.stuffingGroupId) {
      initData = await this.initFromStuffingGroup(
        dto.stuffingGroupId,
        user,
        opts,
      );
    } else if (
      Array.isArray(dto.executionGroupIds) &&
      dto.executionGroupIds.length > 0
    ) {
      initData = await this.initFromExecutionGroups(
        dto.executionGroupIds,
        user,
        opts,
      );
    } else if (Array.isArray(dto.stuffingIds) && dto.stuffingIds.length > 0) {
      initData = await this.initFromMultiStuffings(dto.stuffingIds, user, opts);
    } else if (Array.isArray(dto.shipmentIds) && dto.shipmentIds.length > 0) {
      initData = await this.initFromMultiShipments(dto.shipmentIds, user, opts);
    } else if (dto.shipmentId) {
      initData = await this.initFromShipment(dto.shipmentId, user, opts);
    }

    if (initData?.existingPackingListId && !dto.overwrite) {
      throw new BadRequestException(
        `Packing List (${initData.existingPackingListNumber || `#${initData.existingPackingListId}`}) already exists for the selected stuffing execution.`,
      );
    }

    const mergedDto: CreatePackingListDto = {
      ...(initData || {}),
      ...dto,
      metadata: {
        ...(initData?.metadata || {}),
        ...(dto.metadata || {}),
      },
    };

    return this.create(mergedDto, user);
  }

  /**
   * Regenerates an existing Packing List from latest Shipment Stuffing Execution & ERP data.
   */
  async regenerate(
    input: { id?: number } & Partial<CreatePackingListDto>,
    user?: any,
  ) {
    let existing: any = null;
    if (input?.id) {
      existing = await this.findOne(Number(input.id), user);
    } else {
      const active = await this.findActivePackingListsForTargets({
        shipmentIds: [
          ...(input.shipmentId ? [Number(input.shipmentId)] : []),
          ...(Array.isArray(input.shipmentIds) ? input.shipmentIds : []),
        ],
        stuffingIds: Array.isArray(input.stuffingIds) ? input.stuffingIds : [],
        stuffingGroupIds: [
          ...(input.stuffingGroupId ? [Number(input.stuffingGroupId)] : []),
          ...(Array.isArray(input.executionGroupIds)
            ? input.executionGroupIds
            : []),
        ],
      });
      if (active.length > 0) {
        existing = await this.findOne(active[0].id, user);
      }
    }

    if (!existing) {
      if (
        input.shipmentId ||
        input.stuffingGroupId ||
        input.stuffingIds?.length ||
        input.shipmentIds?.length ||
        input.executionGroupIds?.length
      ) {
        return this.generate({ ...input, overwrite: true }, user);
      }
      throw new NotFoundException('Packing List not found for regeneration');
    }

    const existingAny = existing as any;
    const executionGroupIds: number[] = Array.isArray(
      existingAny.executionGroupIds,
    )
      ? existingAny.executionGroupIds
      : Array.isArray(existingAny.metadata?.executionGroupIds)
        ? existingAny.metadata.executionGroupIds
        : [];
    const stuffingIds: number[] = Array.isArray(existingAny.stuffingIds)
      ? existingAny.stuffingIds
      : Array.isArray(existingAny.metadata?.stuffingIds)
        ? existingAny.metadata.stuffingIds
        : [];
    const shipmentIds: number[] = Array.isArray(existingAny.shipmentIds)
      ? existingAny.shipmentIds
      : Array.isArray(existingAny.metadata?.shipmentIds)
        ? existingAny.metadata.shipmentIds
        : [];
    const stuffingGroupId =
      existingAny.stuffingGroupId ||
      existingAny.stuffingGroupLink?.stuffingGroupId ||
      existingAny.metadata?.stuffingGroupId ||
      null;

    let refreshedInit: any = null;
    if (stuffingGroupId) {
      refreshedInit = await this.initFromStuffingGroup(
        Number(stuffingGroupId),
        user,
        { forRegenerate: true },
      );
    } else if (executionGroupIds.length > 0) {
      refreshedInit = await this.initFromExecutionGroups(
        executionGroupIds,
        user,
        { forRegenerate: true },
      );
    } else if (stuffingIds.length > 0) {
      refreshedInit = await this.initFromMultiStuffings(stuffingIds, user, {
        forRegenerate: true,
      });
    } else if (shipmentIds.length > 1) {
      refreshedInit = await this.initFromMultiShipments(shipmentIds, user, {
        forRegenerate: true,
      });
    } else if (existing.shipmentId || shipmentIds.length === 1) {
      refreshedInit = await this.initFromShipment(
        Number(existing.shipmentId || shipmentIds[0]),
        user,
        { forRegenerate: true },
      );
    } else {
      throw new BadRequestException(
        'This Packing List is not linked to a shipment or stuffing execution to regenerate from.',
      );
    }

    const patch: UpdatePackingListDto = {
      sellerDetails: refreshedInit.sellerDetails,
      consigneeDetails: refreshedInit.consigneeDetails,
      notifyPartyDetails: refreshedInit.notifyPartyDetails,
      countryOfOrigin: refreshedInit.countryOfOrigin,
      countryOfFinalDestination: refreshedInit.countryOfFinalDestination,
      termsOfDeliveryPayment: refreshedInit.termsOfDeliveryPayment,
      carriageBy: refreshedInit.carriageBy,
      placeOfLoading: refreshedInit.placeOfLoading,
      placeOfUnloading: refreshedInit.placeOfUnloading,
      finalDestination: refreshedInit.finalDestination,
      truckNumbers: refreshedInit.truckNumbers,
      containerNumbers: refreshedInit.containerNumbers,
      goodsItems: refreshedInit.goodsItems,
      totalQuantity: refreshedInit.totalQuantity,
      totalNetWeight: refreshedInit.totalNetWeight,
      totalGrossWeight: refreshedInit.totalGrossWeight,
      totalPackages: refreshedInit.totalPackages,
      declaration: refreshedInit.declaration || existing.declaration,
      metadata: {
        ...(existing.metadata || {}),
        ...(refreshedInit.metadata || {}),
        regeneratedAt: new Date().toISOString(),
      },
    };

    return this.update(existing.id, patch, user);
  }

  /**
   * Retrieves list of Packing Lists with search and filters
   */
  async findAll(query: QueryPackingListDto, user?: any) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 10));
    const offset = (page - 1) * limit;

    const where: any = {};

    if (query.companyId) {
      where.companyId = query.companyId;
    } else if (user?.companyId) {
      where.companyId = user.companyId;
    }

    if (query.salesContractId) {
      where.salesContractId = query.salesContractId;
    }

    const seqForSearch = (this.packingListModel as any)?.sequelize;
    const findMappedIdsByShipmentIds = async (
      sIds: number[],
    ): Promise<number[]> => {
      const cleanIds = Array.from(
        new Set(sIds.map(Number).filter((v) => Number.isSafeInteger(v) && v > 0)),
      );
      if (cleanIds.length === 0) return [];
      const found = new Set<number>();
      if (seqForSearch && typeof seqForSearch.query === 'function') {
        try {
          const [rowsA]: any = await seqForSearch.query(
            `SELECT packing_list_id AS id
             FROM packing_list_stuffing_groups
             WHERE jsonb_typeof(shipment_ids) = 'array'
               AND EXISTS (
                 SELECT 1
                 FROM jsonb_array_elements_text(shipment_ids) AS elem(val)
                 WHERE elem.val ~ '^[0-9]+$' AND elem.val::int IN (:cleanIds)
               )`,
            { replacements: { cleanIds } },
          );
          for (const r of Array.isArray(rowsA) ? rowsA : []) {
            if (r?.id) found.add(Number(r.id));
          }
          const [rowsB]: any = await seqForSearch.query(
            `SELECT id
             FROM packing_lists
             WHERE jsonb_typeof(metadata->'shipmentIds') = 'array'
               AND EXISTS (
                 SELECT 1
                 FROM jsonb_array_elements_text(metadata->'shipmentIds') AS elem(val)
                 WHERE elem.val ~ '^[0-9]+$' AND elem.val::int IN (:cleanIds)
               )`,
            { replacements: { cleanIds } },
          );
          for (const r of Array.isArray(rowsB) ? rowsB : []) {
            if (r?.id) found.add(Number(r.id));
          }
        } catch (err) {
          this.logger.warn(
            `Could not query mapped packing list IDs by shipmentIds: ${err.message}`,
          );
        }
      }
      return Array.from(found);
    };

    const andConditions: any[] = [];

    if (query.shipmentId) {
      const targetSid = Number(query.shipmentId);
      const mappedIds = await findMappedIdsByShipmentIds([targetSid]);
      andConditions.push({
        [Op.or]: [
          { shipmentId: query.shipmentId },
          ...(mappedIds.length > 0 ? [{ id: { [Op.in]: mappedIds } }] : []),
        ],
      });
    }

    if (query.status && query.status !== 'all') {
      where.status = query.status;
    }

    if (query.currency) {
      where.currency = query.currency.toUpperCase();
    }

    if (query.packingListDateFrom || query.packingListDateTo) {
      where.packingListDate = {};
      if (query.packingListDateFrom) {
        where.packingListDate[Op.gte] = query.packingListDateFrom;
      }
      if (query.packingListDateTo) {
        where.packingListDate[Op.lte] = query.packingListDateTo;
      }
    }

    if (query.businessReference) {
      const txId = await resolveBusinessTransactionId(
        query.businessReference,
        where.companyId,
      );
      if (txId && txId !== -1) {
        const contracts = await this.contractModel.findAll({
          where: { businessTransactionId: txId },
          attributes: ['id'],
        });
        const shipments = await this.shipmentModel.findAll({
          where: { businessTransactionId: txId },
          attributes: ['id'],
        });
        const cIds = contracts.map((c) => c.id);
        const sIds = shipments.map((s) => s.id);
        const mappedIds = await findMappedIdsByShipmentIds(sIds);
        andConditions.push({
          [Op.or]: [
            ...(cIds.length > 0 ? [{ salesContractId: { [Op.in]: cIds } }] : []),
            ...(sIds.length > 0 ? [{ shipmentId: { [Op.in]: sIds } }] : []),
            ...(mappedIds.length > 0 ? [{ id: { [Op.in]: mappedIds } }] : []),
            {
              'metadata.businessReference': query.businessReference
                .trim()
                .toUpperCase(),
            },
          ],
        });
      }
    }

    if (query.search) {
      const s = `%${query.search.trim()}%`;
      const orConditions: any[] = [
        { packingListNumber: { [Op.iLike]: s } },
        { sellerOrderNo: { [Op.iLike]: s } },
        { exporterRef: { [Op.iLike]: s } },
        { otherRef: { [Op.iLike]: s } },
        { 'consigneeDetails.name': { [Op.iLike]: s } },
        { 'metadata.businessReference': { [Op.iLike]: s } },
      ];

      if (isBusinessReferenceSearch(query.search)) {
        const txId = await resolveBusinessTransactionId(
          query.search,
          where.companyId,
        );
        if (txId && txId !== -1) {
          const contracts = await this.contractModel.findAll({
            where: { businessTransactionId: txId },
            attributes: ['id'],
          });
          const shipments = await this.shipmentModel.findAll({
            where: { businessTransactionId: txId },
            attributes: ['id'],
          });
          const cIds = contracts.map((c) => c.id);
          const sIds = shipments.map((s) => s.id);
          const mappedIds = await findMappedIdsByShipmentIds(sIds);
          if (cIds.length > 0) {
            orConditions.push({ salesContractId: { [Op.in]: cIds } });
          }
          if (sIds.length > 0) {
            orConditions.push({ shipmentId: { [Op.in]: sIds } });
          }
          if (mappedIds.length > 0) {
            orConditions.push({ id: { [Op.in]: mappedIds } });
          }
        }
      }
      andConditions.push({ [Op.or]: orConditions });
    }

    if (andConditions.length > 0) {
      where[Op.and] = andConditions;
    }

    const sortBy = query.sortBy || 'createdAt';
    const sortOrder = query.sortOrder === 'ASC' ? 'ASC' : 'DESC';

    const findAllIncludes: any[] = [
      {
        model: SalesContract,
        as: 'salesContract',
        attributes: [
          'id',
          'contractNumber',
          'contractDate',
          'businessTransactionId',
        ],
        required: false,
        include: [
          {
            model: BusinessTransaction,
            as: 'businessTransaction',
            attributes: ['id', 'businessReference'],
            required: false,
          },
        ],
      },
      {
        model: SalesContractShipment,
        as: 'shipment',
        attributes: [
          'id',
          'shipmentReference',
          'quantity',
          'shipmentDate',
          'businessTransactionId',
        ],
        required: false,
        include: [
          {
            model: BusinessTransaction,
            as: 'businessTransaction',
            attributes: ['id', 'businessReference'],
            required: false,
          },
        ],
      },
    ];
    if (this.packingListStuffingGroupModel) {
      findAllIncludes.push({
        model: PackingListStuffingGroup,
        as: 'stuffingGroupLink',
        required: false,
      });
    }

    const { rows, count } = await this.packingListModel.findAndCountAll({
      where,
      limit,
      offset,
      order: [[sortBy, sortOrder]],
      include: findAllIncludes,
    });

    const missingContractNos = rows
      .filter((r) => !r.salesContract && !r.shipment && r.sellerOrderNo)
      .map((r) => r.sellerOrderNo as string);

    const contractMapByNo = new Map<string, any>();
    if (missingContractNos.length > 0) {
      try {
        const foundContracts = await this.contractModel.findAll({
          where: {
            contractNumber: { [Op.in]: missingContractNos },
          },
          include: [
            {
              model: BusinessTransaction,
              as: 'businessTransaction',
              attributes: ['id', 'businessReference'],
              required: false,
            },
          ],
        });
        foundContracts.forEach((c) => {
          if (c.contractNumber) {
            contractMapByNo.set(c.contractNumber, c);
          }
        });
      } catch (e) {
        this.logger.warn(
          `Could not lookup contracts by sellerOrderNo: ${e.message}`,
        );
      }
    }

    const data = rows.map((pl) => {
      const plain = pl.get({ plain: true });
      const fallbackContract = plain.sellerOrderNo
        ? contractMapByNo.get(plain.sellerOrderNo)
        : null;
      const businessRef =
        plain.metadata?.businessReference ||
        plain.shipment?.businessTransaction?.businessReference ||
        plain.salesContract?.businessTransaction?.businessReference ||
        fallbackContract?.businessTransaction?.businessReference ||
        plain.shipment?.shipmentReference ||
        null;
      const groupShipmentIds = Array.isArray(
        plain.stuffingGroupLink?.shipmentIds,
      )
        ? plain.stuffingGroupLink.shipmentIds
            .map(Number)
            .filter((id: number) => id > 0)
        : Array.isArray(plain.metadata?.shipmentIds)
          ? plain.metadata.shipmentIds
              .map(Number)
              .filter((id: number) => id > 0)
          : [];
      const stuffingIds = Array.isArray(plain.metadata?.stuffingIds)
        ? plain.metadata.stuffingIds.map(Number).filter((id: number) => id > 0)
        : [];
      const executionGroupIds = Array.isArray(
        plain.metadata?.executionGroupIds,
      )
        ? plain.metadata.executionGroupIds
            .map(Number)
            .filter((id: number) => id > 0)
        : [];
      const shipmentReferences = Array.isArray(
        plain.metadata?.shipmentReferences,
      )
        ? plain.metadata.shipmentReferences
        : [];
      const stuffingGroupId =
        plain.stuffingGroupLink?.stuffingGroupId ||
        plain.metadata?.stuffingGroupId ||
        null;
      const isMultiShipment = Boolean(
        stuffingGroupId ||
          groupShipmentIds.length > 1 ||
          stuffingIds.length > 1 ||
          executionGroupIds.length > 1 ||
          plain.metadata?.isMultiShipment,
      );

      return {
        ...plain,
        businessReference: businessRef,
        ...(isMultiShipment
          ? {
              isMultiShipment: true,
              stuffingGroupId,
              executionGroupIds,
              stuffingIds,
              shipmentIds: groupShipmentIds,
              shipmentReferences,
            }
          : {}),
      };
    });

    const totalPages = Math.ceil(count / limit);

    return {
      data,
      total: count,
      totalPages,
      page,
      limit,
    };
  }

  /**
   * Retrieves a single Packing List by ID, hydrating all mapped shipments and stuffing data.
   */
  async findOne(id: number, user?: any) {
    const findOneIncludes: any[] = [
      {
        model: SalesContract,
        as: 'salesContract',
        include: [
          { model: Partner, as: 'buyer' },
          { model: Partner, as: 'seller' },
          {
            model: BusinessTransaction,
            as: 'businessTransaction',
            attributes: ['id', 'businessReference'],
            required: false,
          },
        ],
      },
      {
        model: SalesContractShipment,
        as: 'shipment',
        include: [
          {
            model: ShipmentStuffing,
            as: 'stuffingExecution',
          },
          {
            model: BusinessTransaction,
            as: 'businessTransaction',
            attributes: ['id', 'businessReference'],
            required: false,
          },
        ],
      },
      {
        model: PurchaseContract,
        as: 'purchaseContract',
      },
      {
        model: Company,
        as: 'company',
      },
    ];
    if (this.packingListStuffingGroupModel) {
      findOneIncludes.push({
        model: PackingListStuffingGroup,
        as: 'stuffingGroupLink',
        required: false,
      });
    }

    const packingList = await this.packingListModel.findByPk(id, {
      include: findOneIncludes,
    });

    if (!packingList) {
      throw new NotFoundException(`Packing List #${id} not found`);
    }

    const plain =
      typeof (packingList as any).get === 'function'
        ? (packingList as any).get({ plain: true })
        : { ...(packingList as any) };
    if (
      user?.companyId &&
      plain.companyId &&
      Number(plain.companyId) !== Number(user.companyId)
    ) {
      throw new NotFoundException(`Packing List #${id} not found`);
    }
    let fallbackContract: any = null;
    if (!plain.shipment && !plain.salesContract && plain.sellerOrderNo) {
      try {
        fallbackContract = await this.contractModel.findOne({
          where: { contractNumber: plain.sellerOrderNo },
          include: [
            {
              model: BusinessTransaction,
              as: 'businessTransaction',
              attributes: ['id', 'businessReference'],
              required: false,
            },
          ],
        });
      } catch (e) {
        this.logger.warn(
          `Could not lookup contract for sellerOrderNo: ${e.message}`,
        );
      }
    }

    const groupLink = plain.stuffingGroupLink;
    const grpId =
      groupLink?.stuffingGroupId || plain.metadata?.stuffingGroupId || null;
    const executionGroupIds: number[] = Array.isArray(
      plain.metadata?.executionGroupIds,
    )
      ? plain.metadata.executionGroupIds
          .map(Number)
          .filter((sid: number) => Number.isSafeInteger(sid) && sid > 0)
      : grpId
        ? [Number(grpId)]
        : [];
    let grpStuffingIds: number[] = Array.isArray(plain.metadata?.stuffingIds)
      ? plain.metadata.stuffingIds
          .map(Number)
          .filter((sid: number) => Number.isSafeInteger(sid) && sid > 0)
      : [];

    let grpShipmentIds: number[] = Array.isArray(groupLink?.shipmentIds)
      ? groupLink.shipmentIds
          .map(Number)
          .filter((sid: number) => Number.isSafeInteger(sid) && sid > 0)
      : Array.isArray(plain.metadata?.shipmentIds)
        ? plain.metadata.shipmentIds
            .map(Number)
            .filter((sid: number) => Number.isSafeInteger(sid) && sid > 0)
        : [];

    if (
      grpShipmentIds.length === 0 &&
      executionGroupIds.length > 0 &&
      this.stuffingGroupItemModel &&
      typeof this.stuffingGroupItemModel.findAll === 'function'
    ) {
      try {
        const grpItems = await this.stuffingGroupItemModel.findAll({
          where: { stuffingGroupId: { [Op.in]: executionGroupIds } },
          order: [['sequenceOrder', 'ASC']],
        });
        grpShipmentIds = Array.from(
          new Set(
            (grpItems || [])
              .map((it: any) => Number(it.shipmentId))
              .filter((sid) => Number.isSafeInteger(sid) && sid > 0),
          ),
        );
        if (grpStuffingIds.length === 0) {
          grpStuffingIds = Array.from(
            new Set(
              (grpItems || [])
                .map((it: any) => Number(it.shipmentStuffingId))
                .filter((sid) => Number.isSafeInteger(sid) && sid > 0),
            ),
          );
        }
      } catch (e) {
        this.logger.warn(
          `Could not resolve group shipments in findOne for packing list #${id}: ${e.message}`,
        );
      }
    }

    if (
      grpShipmentIds.length === 0 &&
      grpStuffingIds.length > 0 &&
      this.stuffingModel &&
      typeof this.stuffingModel.findAll === 'function'
    ) {
      try {
        const mappedStuffings = await this.stuffingModel.findAll({
          where: { id: { [Op.in]: grpStuffingIds } },
        });
        const byStId = new Map<number, any>(
          (mappedStuffings || []).map((st: any) => [Number(st.id), st]),
        );
        grpShipmentIds = Array.from(
          new Set(
            grpStuffingIds
              .map((stId) => Number(byStId.get(stId)?.shipmentId))
              .filter((sid) => Number.isSafeInteger(sid) && sid > 0),
          ),
        );
      } catch (e) {
        this.logger.warn(
          `Could not resolve stuffings in findOne for packing list #${id}: ${e.message}`,
        );
      }
    }

    const isMulti = Boolean(
      grpId ||
        grpShipmentIds.length > 1 ||
        grpStuffingIds.length > 1 ||
        executionGroupIds.length > 1 ||
        plain.metadata?.isMultiShipment,
    );

    let mappedShipments: any[] = [];
    let mappedShipmentReferences: string[] = Array.isArray(
      plain.metadata?.shipmentReferences,
    )
      ? plain.metadata.shipmentReferences
      : [];
    let mappedBusinessRef: string | null = null;

    if (
      (isMulti || groupLink) &&
      grpShipmentIds.length > 0 &&
      typeof this.shipmentModel?.findAll === 'function'
    ) {
      try {
        const fetchedShipments = await this.shipmentModel.findAll({
          where: { id: { [Op.in]: grpShipmentIds } },
          include: [
            {
              model: ShipmentStuffing,
              as: 'stuffingExecution',
              required: false,
            },
            {
              model: BusinessTransaction,
              as: 'businessTransaction',
              attributes: ['id', 'businessReference'],
              required: false,
            },
          ],
        });
        if (Array.isArray(fetchedShipments) && fetchedShipments.length > 0) {
          const byId = new Map<number, any>(
            fetchedShipments.map((sh: any) => [
              Number(sh.id),
              typeof sh.get === 'function' ? sh.get({ plain: true }) : sh,
            ]),
          );
          mappedShipments = grpShipmentIds
            .map((sid) => byId.get(sid))
            .filter(Boolean);

          if (mappedShipments.length > 0) {
            mappedShipmentReferences = mappedShipments.map(
              (sh) => sh.shipmentReference || `SHP-${sh.id}`,
            );
            const derivedStuffingIds = Array.from(
              new Set(
                mappedShipments
                  .map((sh) => Number(sh.stuffingExecution?.id))
                  .filter((sid) => Number.isSafeInteger(sid) && sid > 0),
              ),
            );
            if (derivedStuffingIds.length > 0 && grpStuffingIds.length === 0) {
              grpStuffingIds = derivedStuffingIds;
            }
            const bRefs = Array.from(
              new Set(
                mappedShipments
                  .map(
                    (sh) =>
                      sh.businessTransaction?.businessReference ||
                      plain.salesContract?.businessTransaction
                        ?.businessReference,
                  )
                  .filter(Boolean),
              ),
            );
            if (bRefs.length > 0) {
              mappedBusinessRef = bRefs.join(', ');
            }
          }
        }
      } catch (e) {
        this.logger.warn(
          `Could not hydrate mapped shipments for packing list #${id}: ${e.message}`,
        );
      }
    }

    const businessRef =
      plain.metadata?.businessReference ||
      mappedBusinessRef ||
      plain.shipment?.businessTransaction?.businessReference ||
      plain.salesContract?.businessTransaction?.businessReference ||
      fallbackContract?.businessTransaction?.businessReference ||
      plain.shipment?.shipmentReference ||
      null;

    const attachField = (key: string, value: any) => {
      if (typeof (packingList as any).setDataValue === 'function') {
        (packingList as any).setDataValue(key, value);
      }
      (packingList as any)[key] = value;
    };

    attachField('businessReference', businessRef);

    const resolvedCodeForFindOne =
      plain.salesContract?.exportCommercialCode ||
      fallbackContract?.exportCommercialCode ||
      null;
    if (resolvedCodeForFindOne) {
      attachField('exportCommercialCode', resolvedCodeForFindOne);
    }

    if (isMulti) {
      attachField('isMultiShipment', true);
      attachField('stuffingGroupId', grpId);
      attachField('executionGroupIds', executionGroupIds);
      attachField('stuffingIds', grpStuffingIds);
      attachField('shipmentIds', grpShipmentIds);
      attachField('shipmentReferences', mappedShipmentReferences);
      if (mappedShipments.length > 0) {
        attachField('shipments', mappedShipments);
      }
    }

    return packingList;
  }

  /**
   * Updates an existing Packing List while preserving stuffing-group mappings
   */
  async update(id: number, dto: UpdatePackingListDto, user?: any) {
    const packingList = await this.findOne(id, user);
    if (
      dto.salesContractId !== undefined &&
      Number(dto.salesContractId || 0) !==
        Number(packingList.salesContractId || 0)
    ) {
      throw new BadRequestException(
        'A Packing List cannot be reassigned to a different Sales Contract.',
      );
    }

    if (dto.goodsItems) {
      let totalQty = 0;
      let totalNet = 0;
      let totalGross = 0;
      const goods = dto.goodsItems.map((item) => {
        const q = this.roundWeight(Number(item.quantity || 0));
        const nw = this.roundWeight(
          item.netWeight !== undefined && item.netWeight !== null
            ? Number(item.netWeight)
            : q,
        );
        const gw = this.roundWeight(
          item.grossWeight !== undefined && item.grossWeight !== null
            ? Number(item.grossWeight)
            : nw,
        );
        totalQty += q;
        totalNet += nw;
        totalGross += gw;
        return {
          ...item,
          quantity: q,
          netWeight: nw,
          grossWeight: gw,
        };
      });
      dto.goodsItems = goods;
      dto.totalQuantity =
        dto.totalQuantity !== undefined
          ? this.roundWeight(dto.totalQuantity)
          : this.roundWeight(totalQty);
      dto.totalNetWeight =
        dto.totalNetWeight !== undefined
          ? this.roundWeight(dto.totalNetWeight)
          : this.roundWeight(totalNet);
      dto.totalGrossWeight =
        dto.totalGrossWeight !== undefined
          ? this.roundWeight(dto.totalGrossWeight)
          : this.roundWeight(totalGross);
      dto.totalPackages =
        dto.totalPackages || this.summarizePackagesText(goods);
    }

    const existingMeta = packingList.metadata || {};
    const plAny = packingList as any;
    const isGrouped = Boolean(
      plAny.isMultiShipment ||
        packingList.stuffingGroupLink ||
        existingMeta.isMultiShipment,
    );

    const updatedMetadata = {
      ...existingMeta,
      ...(dto.metadata || {}),
      ...(dto.placeOfReceiptByPreCarrier
        ? { placeOfReceiptByPreCarrier: dto.placeOfReceiptByPreCarrier }
        : {}),
      ...(isGrouped
        ? {
            isMultiShipment: true,
            ...(plAny.stuffingGroupId || existingMeta.stuffingGroupId
              ? {
                  stuffingGroupId:
                    plAny.stuffingGroupId || existingMeta.stuffingGroupId,
                }
              : {}),
            ...(Array.isArray(plAny.executionGroupIds) &&
            plAny.executionGroupIds.length > 0
              ? { executionGroupIds: plAny.executionGroupIds }
              : Array.isArray(existingMeta.executionGroupIds)
                ? { executionGroupIds: existingMeta.executionGroupIds }
                : {}),
            ...(Array.isArray(plAny.stuffingIds) &&
            plAny.stuffingIds.length > 0
              ? { stuffingIds: plAny.stuffingIds }
              : Array.isArray(existingMeta.stuffingIds)
                ? { stuffingIds: existingMeta.stuffingIds }
                : {}),
            ...(Array.isArray(plAny.shipmentIds) &&
            plAny.shipmentIds.length > 0
              ? { shipmentIds: plAny.shipmentIds }
              : Array.isArray(existingMeta.shipmentIds)
                ? { shipmentIds: existingMeta.shipmentIds }
                : {}),
            ...(Array.isArray(plAny.shipmentReferences) &&
            plAny.shipmentReferences.length > 0
              ? { shipmentReferences: plAny.shipmentReferences }
              : Array.isArray(existingMeta.shipmentReferences)
                ? { shipmentReferences: existingMeta.shipmentReferences }
                : {}),
          }
        : {}),
    };

    const {
      stuffingIds: _omitStuffingIds,
      executionGroupIds: _omitExecutionGroupIds,
      shipmentIds: _omitShipmentIds,
      stuffingGroupId: _omitStuffingGroupId,
      overwrite: _omitOverwrite,
      id: _omitId,
      shipmentId: dtoShipmentId,
      ...columnPatch
    } = dto as any;

    await packingList.update({
      ...columnPatch,
      ...(isGrouped
        ? {}
        : dtoShipmentId !== undefined
          ? { shipmentId: dtoShipmentId }
          : {}),
      metadata: updatedMetadata,
      updatedBy: user?.id || packingList.updatedBy,
    });

    return this.findOne(id, user);
  }

  async remove(id: number, user?: any) {
    const packingList = await this.findOne(id, user);
    await packingList.destroy();
    return {
      success: true,
      message: `Packing List #${id} deleted successfully`,
    };
  }

  async previewNextNumber(
    companyId: number | null,
    contractNumber?: string | null,
    manualSequence?: number | string,
  ) {
    return this.packingListNumberService.previewNextNumber(
      companyId,
      contractNumber || 'SC000000',
      manualSequence,
    );
  }

  async setInitialSequence(companyId: number | null, sequence: number) {
    return this.packingListNumberService.setInitialSequence(
      companyId,
      sequence,
    );
  }

  async uploadSignatureOrStamp(
    file: Express.Multer.File,
    type: 'signature' | 'stamp',
  ) {
    return this.signatureProvider.saveUploadedFile(file, type);
  }
}
