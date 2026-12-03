import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { ShipmentService } from '../../sales-contracts/shipment.service';
import { InjectModel } from '@nestjs/sequelize';
import { Op, QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { PurchaseContract } from '../models/purchase-contract.model';
import { PurchaseContractItem } from '../models/purchase-contract-item.model';
import { PurchaseContractShipment } from '../models/purchase-contract-shipment.model';
import { PurchaseContractRequiredDocument } from '../models/purchase-contract-required-document.model';
import { SalesContract } from '../../sales-contracts/models/sales-contract.model';
import { Enquiry } from '../../enquiries/models/enquiry.model';
import { SalesContractShipment } from '../../sales-contracts/models/sales-contract-shipment.model';
import { Partner } from '../../masters/partner/partner.model';
import { PartnerRole } from '../../masters/partner-role/partner-role.model';
import { PaymentTerm } from '../../masters/payment-term/payment-term.model';
import { ShipmentType } from '../../masters/shipment-type/shipment-type.model';
import { evaluateFreightRequired } from '../../masters/shipment-type/freight-rule-engine.service';
import { SalesContractItem } from '../../sales-contracts/models/sales-contract-item.model';
import { Product } from '../../masters/product/product.model';
import { CreatePurchaseContractDto } from '../dto/create-purchase-contract.dto';
import {
  UpdatePurchaseContractDto,
  UpdatePurchaseContractStatusDto,
} from '../dto/update-purchase-contract.dto';
import {
  PurchaseContractActivityService,
  PC_ACTIONS,
} from './purchase-contract-activity.service';
import { BusinessTransactionService } from '../../system/services/business-transaction.service';
import { formatLogisticsLocation } from '../../logistics/utils/logistics-location.util';
import { getContractTransportMode } from '../../sales-contracts/utils/quantity-description.util';
import {
  formatQuantityMt,
  fromMilliUnits,
  getAllowedPurchaseQuantities,
  toMilliUnits,
} from '../../sales-contracts/utils/shipment-distribution.util';

// Status transition rules
const STATUS_TRANSITIONS: Record<string, string[]> = {
  Draft: ['In Progress', 'Cancelled'],
  'In Progress': [
    'Awaiting Documents',
    'Ready for Dispatch',
    'Completed',
    'Cancelled',
  ],
  'Awaiting Documents': [
    'In Progress',
    'Ready for Dispatch',
    'Completed',
    'Cancelled',
  ],
  'Ready for Dispatch': ['Completed', 'Cancelled'],
  Completed: ['Closed'],
  Closed: [],
  Cancelled: ['Draft'],
};

@Injectable()
export class PurchaseContractService {
  constructor(
    @InjectModel(PurchaseContract)
    private readonly model: typeof PurchaseContract,
    @InjectModel(PurchaseContractItem)
    private readonly itemModel: typeof PurchaseContractItem,
    @InjectModel(PurchaseContractShipment)
    private readonly shipmentLinkModel: typeof PurchaseContractShipment,
    @InjectModel(PurchaseContractRequiredDocument)
    private readonly docModel: typeof PurchaseContractRequiredDocument,
    @InjectModel(SalesContract)
    private readonly salesContractModel: typeof SalesContract,
    @InjectModel(SalesContractShipment)
    private readonly salesShipmentModel: typeof SalesContractShipment,
    private readonly activityService: PurchaseContractActivityService,
    private readonly sequelize: Sequelize,
    private readonly businessTransactionService: BusinessTransactionService,
    @Inject(forwardRef(() => ShipmentService))
    private readonly shipmentService: ShipmentService,
  ) {}

  private async validateForeignKeys(
    companyId: number,
    dto: any,
    contractType = 'MTT',
  ) {
    if (dto.buyerId) {
      const buyer = await Partner.findOne({
        where: { id: dto.buyerId, companyId },
      });
      if (!buyer)
        throw new BadRequestException(
          'Buyer not found or does not belong to company',
        );
    }
    if (dto.sellerId) {
      const seller = await Partner.findOne({
        where: { id: dto.sellerId, companyId },
      });
      if (!seller)
        throw new BadRequestException(
          'Seller not found or does not belong to company',
        );
    }
    if (dto.brokerId) {
      const broker = await Partner.findOne({
        where: { id: dto.brokerId, companyId },
      });
      if (!broker)
        throw new BadRequestException(
          'Broker not found or does not belong to company',
        );

      const requiredRoleName =
        String(contractType).toLowerCase() === 'export'
          ? 'DOMESTIC BROKER'
          : 'INTERNATIONAL BROKER';
      const requiredRole = await PartnerRole.findOne({
        where: { name: { [Op.iLike]: requiredRoleName } },
      });
      if (!requiredRole)
        throw new BadRequestException(
          `Required broker role "${requiredRoleName}" is not configured`,
        );
      if (broker.partnerRoleId !== requiredRole.id)
        throw new BadRequestException(
          `Broker must have the "${requiredRoleName}" role for ${contractType} contracts`,
        );
    }
    if (dto.paymentTermId) {
      const pt = await PaymentTerm.findOne({
        where: { id: dto.paymentTermId, companyId },
      });
      if (!pt)
        throw new BadRequestException(
          'Payment Term not found or does not belong to company',
        );
    }
    if (dto.shipmentTypeId) {
      const shipmentType = await ShipmentType.findOne({
        where: { id: dto.shipmentTypeId, companyId },
      });
      if (!shipmentType)
        throw new BadRequestException(
          'Shipment Type not found or does not belong to company',
        );
    }
  }

  /**
   * Auto-create flow: Called by ShipmentService after first shipment save.
   * Idempotent — if PC already exists for this sales contract, returns it.
   */
  calculatePaymentDueDate(
    contractDate: string | Date,
    days = 7,
  ): string | null {
    if (!contractDate) return null;
    let year: number;
    let month: number;
    let day: number;

    if (typeof contractDate === 'string') {
      const trimmed = contractDate.trim().split('T')[0];
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
      if (match) {
        year = Number(match[1]);
        month = Number(match[2]) - 1;
        day = Number(match[3]);
      } else {
        const d = new Date(contractDate);
        if (isNaN(d.getTime())) return null;
        year = d.getUTCFullYear();
        month = d.getUTCMonth();
        day = d.getUTCDate();
      }
    } else if (contractDate instanceof Date) {
      if (isNaN(contractDate.getTime())) return null;
      year = contractDate.getUTCFullYear();
      month = contractDate.getUTCMonth();
      day = contractDate.getUTCDate();
    } else {
      return null;
    }

    const utcDate = new Date(Date.UTC(year, month, day));
    utcDate.setUTCDate(utcDate.getUTCDate() + days);

    const resYear = utcDate.getUTCFullYear();
    const resMonth = String(utcDate.getUTCMonth() + 1).padStart(2, '0');
    const resDay = String(utcDate.getUTCDate()).padStart(2, '0');

    return `${resYear}-${resMonth}-${resDay}`;
  }

  public getPcQuantity(pc: any): number {
    if (
      pc.quantity !== undefined &&
      pc.quantity !== null &&
      pc.quantity !== ''
    ) {
      const q = Number(pc.quantity);
      if (!isNaN(q)) return q;
    }
    if (Array.isArray(pc.items) && pc.items.length > 0) {
      const itemTotal = pc.items.reduce(
        (s: number, it: any) => s + (Number(it.quantity) || 0),
        0,
      );
      if (!isNaN(itemTotal)) return itemTotal;
    }
    return 0;
  }

  private async getFreshShipmentSchedule(purchaseContractId: number) {
    const links = await this.shipmentLinkModel.findAll({
      where: { purchaseContractId },
      include: [
        {
          model: SalesContractShipment,
          as: 'shipment',
          attributes: ['id', 'shipmentNo', 'quantity', 'shipmentSequence'],
        },
      ],
      order: [['createdAt', 'ASC']],
    });
    return links.map((link: any) => ({
      shipmentId: link.shipmentId,
      shipmentNo: link.shipment?.shipmentNo ?? null,
      quantity: Number(link.shipment?.quantity) || 0,
      shipmentSequence: link.shipment?.shipmentSequence ?? null,
    }));
  }

  /**
   * CANONICAL shipment reallocation engine across all active Purchase Contracts
   * linked to a Sales Contract.
   *
   * 1. Fetches Sales Contract and all its existing shipments (in sequence).
   * 2. Fetches all active Purchase Contracts linked to the Sales Contract.
   * 3. Validates Total Purchase Contract Quantity <= Sales Contract Quantity.
   * 4. Recalculates shipment allocation based on the updated quantities.
   * 5. Reassigns available shipments in order.
   * 6. Updates ONLY the PurchaseContract ↔ Shipment mapping (never touches shipments).
   */
  public async reallocateSalesContractShipments(
    salesContractId: number,
    transaction?: any,
  ): Promise<void> {
    const execute = async (tx?: any) => {
      // 1. Fetch Sales Contract
      const salesContract = await this.salesContractModel.findByPk(
        salesContractId,
        {
          attributes: ['id', 'totalQuantity', 'shipmentTypeId'],
          include: [
            {
              model: SalesContractItem,
              attributes: ['quantity', 'qtyPerCount'],
            },
            {
              model: ShipmentType,
              as: 'shipmentType',
            },
          ],
          transaction: tx,
        },
      );
      if (!salesContract) return;

      const scTotalQty =
        Number(salesContract.totalQuantity) ||
        (salesContract.items || []).reduce(
          (sum, item) => sum + (Number(item.quantity) || 0),
          0,
        );

      // 2. Fetch all existing Sales Contract Shipments in sequence order
      // Shipments are NEVER deleted or recreated
      const salesShipments = await this.salesShipmentModel.findAll({
        where: { salesContractId },
        attributes: ['id', 'quantity', 'shipmentSequence', 'shipmentNo'],
        order: [
          ['shipmentSequence', 'ASC'],
          ['shipmentNo', 'ASC'],
          ['id', 'ASC'],
        ],
        transaction: tx,
      });

      // 3. Fetch all active Purchase Contracts linked to this Sales Contract
      const activePcs = await this.model.findAll({
        where: {
          salesContractId,
          status: { [Op.notIn]: ['Cancelled', 'Rejected'] },
        },
        include: [
          {
            model: PurchaseContractItem,
            as: 'items',
            attributes: ['id', 'quantity'],
          },
          {
            model: ShipmentType,
            as: 'shipmentType',
          },
        ],
        order: [['id', 'ASC']],
        transaction: tx,
      });

      const allScPcs = await this.model.findAll({
        where: { salesContractId },
        attributes: ['id'],
        transaction: tx,
      });
      const allScPcIds = allScPcs.map((p) => p.id);

      if (activePcs.length === 0) {
        if (allScPcIds.length > 0) {
          await this.shipmentLinkModel.destroy({
            where: {
              purchaseContractId: { [Op.in]: allScPcIds },
            },
            transaction: tx,
          });
        }
        return;
      }

      // 4. Validate total PC quantity <= Sales Contract quantity
      let totalPcMillis = 0;
      for (const p of activePcs) {
        totalPcMillis += toMilliUnits(this.getPcQuantity(p));
      }
      const totalPcQty = fromMilliUnits(totalPcMillis);
      const scTotalMillis = toMilliUnits(scTotalQty);

      if (totalPcMillis > scTotalMillis) {
        throw new BadRequestException(
          `Total Purchase Contract Quantity (${totalPcQty} MT) exceeds Sales Contract Quantity (${fromMilliUnits(scTotalMillis)} MT).`,
        );
      }

      // 5. Recalculate shipment allocation across active PCs
      let shipmentIndex = 0;
      const pcShipmentMap = new Map<number, number[]>();

      for (const currentPc of activePcs) {
        const pcQty = this.getPcQuantity(currentPc);
        let remainingNeededMillis = toMilliUnits(pcQty);
        const assignedShipmentIds: number[] = [];

        while (
          remainingNeededMillis > 0 &&
          shipmentIndex < salesShipments.length
        ) {
          const shipment = salesShipments[shipmentIndex];
          const shipMillis = toMilliUnits(shipment.quantity);

          if (shipMillis <= 0) {
            shipmentIndex++;
            continue;
          }

          assignedShipmentIds.push(shipment.id);
          remainingNeededMillis -= shipMillis;
          shipmentIndex++;
        }

        pcShipmentMap.set(currentPc.id, assignedShipmentIds);
      }

      // 6. Save the updated Purchase Contract <-> Shipment mapping only
      if (allScPcIds.length > 0) {
        await this.shipmentLinkModel.destroy({
          where: {
            purchaseContractId: { [Op.in]: allScPcIds },
          },
          transaction: tx,
        });
      }

      const newLinks: any[] = [];
      for (const [pcId, shipmentIds] of pcShipmentMap.entries()) {
        for (const shipmentId of shipmentIds) {
          newLinks.push({
            purchaseContractId: pcId,
            shipmentId,
          });
        }
      }

      if (newLinks.length > 0) {
        if (typeof (this.shipmentLinkModel as any).bulkCreate === 'function') {
          await this.shipmentLinkModel.bulkCreate(newLinks, {
            transaction: tx,
          });
        } else {
          for (const link of newLinks) {
            await this.shipmentLinkModel.create(link, { transaction: tx });
          }
        }
      }

    };

    if (transaction) {
      await execute(transaction);
    } else if (this.sequelize?.transaction) {
      await this.sequelize.transaction(async (tx) => {
        await execute(tx);
      });
    } else {
      await execute();
    }
  }

  private async validateQuantityAgainstSalesContract(
    salesContractId: number,
    excludePurchaseContractId: number | null,
    requestedQty: number,
  ): Promise<void> {
    if (requestedQty < 0 || !Number.isFinite(requestedQty)) {
      throw new BadRequestException(
        'Purchase Quantity must be a valid positive number.',
      );
    }

    const salesContract = await this.salesContractModel.findByPk(
      salesContractId,
      {
        attributes: [
          'id',
          'totalQuantity',
          'originTransportMode',
          'destinationTransportMode',
          'transportMode',
        ],
        include: [
          {
            model: SalesContractItem,
            attributes: ['quantity', 'qtyPerCount'],
          },
        ],
      },
    );
    if (!salesContract) throw new NotFoundException('Sales Contract not found');

    const isRailFreight = getContractTransportMode(salesContract) === 'RAIL';

    const scTotalQty =
      Number(salesContract.totalQuantity) ||
      (salesContract.items || []).reduce(
        (sum, item) => sum + (Number(item.quantity) || 0),
        0,
      );
    const scTotalMillis = toMilliUnits(scTotalQty);

    const salesShipments = await this.salesShipmentModel.findAll({
      where: { salesContractId },
      attributes: [
        'id',
        'quantity',
        'status',
        'shipmentSequence',
        'shipmentNo',
      ],
      order: [
        ['shipmentSequence', 'ASC'],
        ['shipmentNo', 'ASC'],
        ['id', 'ASC'],
      ],
    });

    let qtyPerCount = Number(
      (salesContract.items || []).find((item) => Number(item.qtyPerCount) > 0)
        ?.qtyPerCount || 0,
    );

    if (qtyPerCount <= 0) {
      const firstActiveShipment = (salesShipments || []).find(
        (s) => s.status !== 'Cancelled' && Number(s.quantity) > 0,
      );
      if (firstActiveShipment) {
        qtyPerCount = Number(firstActiveShipment.quantity);
      }
    }

    const otherWhere: any = {
      salesContractId,
      status: { [Op.notIn]: ['Cancelled', 'Rejected'] },
    };
    if (excludePurchaseContractId != null) {
      otherWhere.id = { [Op.ne]: excludePurchaseContractId };
    }

    const otherPcs = await this.model.findAll({
      where: otherWhere,
      include: [
        {
          model: PurchaseContractItem,
          as: 'items',
          attributes: ['id', 'quantity'],
        },
      ],
    });

    let otherAllocatedMillis = 0;
    let precedingAllocatedMillis = 0;
    for (const other of otherPcs) {
      const qtyMillis = toMilliUnits(this.getPcQuantity(other));
      otherAllocatedMillis += qtyMillis;
      if (
        excludePurchaseContractId == null ||
        other.id == null ||
        Number(other.id) < Number(excludePurchaseContractId)
      ) {
        precedingAllocatedMillis += qtyMillis;
      }
    }
    const otherAllocated = fromMilliUnits(otherAllocatedMillis);
    const requestedMillis = toMilliUnits(requestedQty);
    const totalMillis = otherAllocatedMillis + requestedMillis;

    if (scTotalMillis < totalMillis) {
      const availableForThisPc = Math.max(
        0,
        fromMilliUnits(scTotalMillis - otherAllocatedMillis),
      );
      throw new BadRequestException(
        `Total Purchase Contract Quantity (${formatQuantityMt(fromMilliUnits(totalMillis))} MT) exceeds Sales Contract Quantity (${fromMilliUnits(scTotalMillis)} MT). ` +
          `Available: ${availableForThisPc} MT ` +
          `(SC Total: ${fromMilliUnits(scTotalMillis)} MT − Other Purchase Contracts: ${otherAllocated} MT).`,
      );
    }

    if (!isRailFreight && requestedQty > 0) {
      const availableMillis =
        scTotalMillis > 0
          ? Math.max(0, scTotalMillis - otherAllocatedMillis)
          : undefined;
      const allowedValues = getAllowedPurchaseQuantities({
        salesContractQty: fromMilliUnits(scTotalMillis),
        qtyPerCount,
        salesShipments,
        precedingAllocated: fromMilliUnits(precedingAllocatedMillis),
        maxAllowedForThisPc:
          availableMillis !== undefined
            ? fromMilliUnits(availableMillis)
            : undefined,
        allowRemainder: false,
      });

      if (allowedValues.length > 0) {
        const isAllowed = allowedValues.some(
          (v) => Math.abs(requestedQty - v) < 0.0001,
        );
        if (!isAllowed) {
          throw new BadRequestException(
            `Invalid Purchase Quantity.\n\n` +
              `Purchase Contract quantity must align with the Sales Contract shipment schedule.\n\n` +
              `Allowed values:\n${allowedValues.join(', ')}`,
          );
        }
      }
    }
  }

  async ensureExists(
    salesContractId: number,
    userId?: number,
    initialShipmentIds?: number[],
    forceNew: boolean = false,
    requestedQuantity?: number,
  ): Promise<PurchaseContract> {
    const salesContract = await this.salesContractModel.findByPk(
      salesContractId,
      {
        attributes: [
          'id',
          'contractNumber',
          'companyId',
          'sellerId',
          'contractDate',
          'enquiryId',
          'businessTransactionId',
          'totalQuantity',
          'brokerId',
          'shipmentTypeId',
          'paymentTermId',
          'currencyCode',
        ],
        include: [
          {
            model: SalesContractItem,
            attributes: ['productId', 'quantity', 'unitPrice', 'remarks'],
            include: [{ model: Product, attributes: ['name'] }],
          },
        ],
      },
    );
    if (!salesContract) throw new NotFoundException('Sales Contract not found');

    const existingPcs = await this.model.findAll({
      where: {
        salesContractId,
        status: { [Op.notIn]: ['Cancelled', 'Rejected'] },
      },
      include: [
        { model: PurchaseContractItem, as: 'items', attributes: ['quantity'] },
      ],
      order: [['id', 'ASC']],
    });

    let salesQty = Number(salesContract.totalQuantity) || 0;
    if (salesQty === 0 && salesContract.items?.length) {
      salesQty = salesContract.items.reduce(
        (s, it) => s + (Number(it.quantity) || 0),
        0,
      );
    }
    let allocatedMillis = 0;
    for (const p of existingPcs) {
      allocatedMillis += toMilliUnits(this.getPcQuantity(p));
    }
    const remainingQty = Math.max(
      0,
      fromMilliUnits(toMilliUnits(salesQty) - allocatedMillis),
    );
    const purchaseQty =
      requestedQuantity != null ? Number(requestedQuantity) : remainingQty;

    if (requestedQuantity != null) {
      await this.validateQuantityAgainstSalesContract(
        salesContractId,
        null,
        purchaseQty,
      );
    }

    let pc: PurchaseContract | null = null;

    if (!forceNew && existingPcs.length > 0) {
      const emptyDraft = existingPcs.find(
        (p) => p.status === 'Draft' && this.getPcQuantity(p) === 0,
      );
      if (emptyDraft) {
        if (remainingQty > 0) {
          await emptyDraft.update({ quantity: String(remainingQty) });
        }
        pc = emptyDraft;
      } else {
        pc = existingPcs[0];
      }
    }

    if (!pc) {
      if (remainingQty <= 0) {
        throw new BadRequestException(
          'Sales Contract is fully allocated; no Purchase Contract can be created.',
        );
      }
      if (purchaseQty <= 0) {
        throw new BadRequestException(
          'Purchase Contract quantity must be greater than zero.',
        );
      }

      const pcCount = await this.model.count({ where: { salesContractId } });
      const contractNumber =
        pcCount > 0
          ? `PC-${salesContract.contractNumber}-${pcCount + 1}`
          : `PC-${salesContract.contractNumber}`;

      pc = await this.model.create({
        salesContractId,
        businessTransactionId: salesContract.businessTransactionId ?? null,
        purchaseType: 'SC',
        contractNumber,
        buyerId: salesContract.sellerId || null,
        brokerId: salesContract.brokerId || null,
        shipmentTypeId: salesContract.shipmentTypeId || null,
        paymentTermId: forceNew ? null : salesContract.paymentTermId || null,
        paymentTermsText: null,
        placeOfLoading: null,
        loadingCountry: null,
        quantity: purchaseQty > 0 ? String(purchaseQty) : null,
        currencyCode: (salesContract as any).currencyCode || null,
        paymentDueDate: salesContract.contractDate
          ? this.calculatePaymentDueDate(salesContract.contractDate)
          : null,
        status: 'Draft',
        createdBy: userId ?? null,
        updatedBy: userId ?? null,
        companyId: salesContract.companyId,
      });

      if (salesContract.items?.length > 0) {
        const scItem = salesContract.items[0] as any;
        await this.itemModel.create({
          purchaseContractId: pc.id,
          productId: scItem.productId || null,
          productName: scItem.product?.name || null,
          quantity: purchaseQty > 0 ? purchaseQty : null,
          productQuality: scItem.remarks || null,
          packing: null,
          bagType: null,
          bagSpec: null,
          stitching: null,
          marking: null,
          ratePerMt:
            !forceNew && scItem.unitPrice != null
              ? Number(scItem.unitPrice)
              : null,
          totalAmount:
            !forceNew && scItem.unitPrice != null && remainingQty > 0
              ? purchaseQty * Number(scItem.unitPrice)
              : null,
        });
      }

      await this.activityService.log(
        pc.id,
        PC_ACTIONS.PC_CREATED,
        `Purchase Contract ${contractNumber} auto-created`,
        userId,
        { salesContractId },
      );

      if (initialShipmentIds?.length) {
        for (const sId of initialShipmentIds) {
          await this.shipmentLinkModel.findOrCreate({
            where: { purchaseContractId: pc.id, shipmentId: sId },
            defaults: { purchaseContractId: pc.id, shipmentId: sId } as any,
          });
        }
      } else {
        await this.reallocateSalesContractShipments(salesContractId);
      }
    }

    if (initialShipmentIds && initialShipmentIds.length > 0) {
      await this.salesShipmentModel.update(
        { status: 'Executed', executionStatus: 'Pending' },
        { where: { id: initialShipmentIds } },
      );
      for (const sId of initialShipmentIds) {
        await this.shipmentService
          .ensureExecutionRecordsForShipmentId(sId, userId)
          .catch((err) => {
            console.warn(
              '[PurchaseContractService] ensureExecutionRecords failed:',
              err?.message,
            );
          });
      }
    }

    return pc;
  }

  /**
   * Create endpoint (supports both SC-linked and Manual MTT creation).
   */
  async create(
    dto: CreatePurchaseContractDto,
    user: any,
  ): Promise<PurchaseContract> {
    const createdPc = await this.sequelize.transaction(async (t) => {
      let pc: PurchaseContract;
      let salesContract: SalesContract | null = null;
      let pcShipmentType: ShipmentType | null = null;
      if (dto.shipmentTypeId) {
        pcShipmentType = await ShipmentType.findOne({
          where: { id: dto.shipmentTypeId, companyId: user?.companyId },
        });
      }

      if (dto.salesContractId) {
        salesContract = await this.salesContractModel.findOne({
          where: { id: dto.salesContractId, companyId: user?.companyId },
          include: [{ model: ShipmentType, as: 'shipmentType' }],
        });
        if (!salesContract)
          throw new NotFoundException(
            'Sales Contract not found or does not belong to company',
          );
        await this.validateForeignKeys(
          user?.companyId,
          {
            brokerId: dto.brokerId || null,
            shipmentTypeId: dto.shipmentTypeId,
          },
          salesContract.contractType || 'Import',
        );
        const itemQuantity = Array.isArray(dto.items)
          ? dto.items.reduce(
              (sum, item) => sum + (Number(item.quantity) || 0),
              0,
            )
          : undefined;
        const requestedQuantity =
          dto.quantity != null && dto.quantity !== ''
            ? Number(dto.quantity)
            : itemQuantity;
        pc = await this.ensureExists(
          dto.salesContractId,
          user?.userId,
          dto.shipmentIds,
          true,
          requestedQuantity,
        );
      } else {
        await this.validateForeignKeys(
          user?.companyId,
          dto,
          dto.purchaseType || 'MTT',
        );

        // Manual MTT creation flow
        const count = await this.model.count({
          where: { purchaseType: 'MTT' },
        });
        const autoNo = `PC-MTT-${String(count + 1001).padStart(6, '0')}`;
        const contractNumber = dto.contractNumber || autoNo;

        pc = await this.model.create({
          salesContractId: null,
          purchaseType: dto.purchaseType || 'MTT',
          contractNumber,
          buyerId: dto.buyerId || null,
          sellerId: dto.sellerId || null,
          sellerContractNo: dto.sellerContractNo || null,
          contractDate: dto.contractDate || null,
          paymentTermId: dto.paymentTermId || null,
          shipmentTypeId: dto.shipmentTypeId || null,
          paymentTermsText: dto.paymentTermsText || null,
          advancePercent:
            dto.advancePercent != null ? Number(dto.advancePercent) : null,
          balancePercent:
            dto.balancePercent != null ? Number(dto.balancePercent) : null,
          penaltyPercent:
            dto.penaltyPercent != null ? Number(dto.penaltyPercent) : null,
          paymentDueDate:
            dto.paymentDueDate ||
            (dto.contractDate
              ? this.calculatePaymentDueDate(dto.contractDate)
              : null),
          unloadingDate: dto.unloadingDate || null,
          brokerId: dto.brokerId || null,
          brokerCommission: dto.brokerCommission || null,
          deliveryPlace:
            pcShipmentType && pcShipmentType.purchaseContractDeliveryPlaceRequired === false
              ? null
              : (dto.deliveryPlace || null),
          placeOfLoading: dto.placeOfLoading || null,
          loadingCountry: dto.loadingCountry || null,
          dispatchDate: dto.dispatchDate || null,
          dispatchToDate: dto.dispatchToDate || null,
          quantity: dto.quantity ? String(dto.quantity) : null,
          currencyCode: dto.currencyCode || null,
          freightRequired: evaluateFreightRequired(
            pcShipmentType,
            null,
          ).freightRequired,
          productQuality: dto.productQuality || null,
          notes: dto.notes || null,
          terms: Array.isArray(dto.terms) ? dto.terms : [],
          status: 'Draft',
          createdBy: user?.userId,
          updatedBy: user?.userId,
          companyId: user?.companyId || null,
        });

        await this.activityService.log(
          pc.id,
          PC_ACTIONS.PC_CREATED,
          `Manual MTT Purchase Contract ${contractNumber} created`,
          user?.userId,
        );
      }

      const scUpdates: any = {};
      if (dto.salesContractId) {
        if (dto.contractDate !== undefined) {
          scUpdates.contractDate = dto.contractDate || null;
        }
        if (dto.shipmentTypeId !== undefined) {
          scUpdates.shipmentTypeId = dto.shipmentTypeId || null;
        }
        let scSt: any = (salesContract as any)?.shipmentType || null;
        if (!scSt && (salesContract as any)?.shipmentTypeId) {
          scSt = await ShipmentType.findByPk((salesContract as any).shipmentTypeId);
        }
        const freightRes = evaluateFreightRequired(pcShipmentType, scSt);
        scUpdates.freightRequired = freightRes.freightRequired;
        if (!freightRes.freightRequired) {
          scUpdates.deliveryPlace = null;
        } else if (dto.deliveryPlace !== undefined) {
          scUpdates.deliveryPlace = dto.deliveryPlace ? String(dto.deliveryPlace) : null;
        }
      }
      if (dto.salesContractId && dto.brokerId !== undefined) {
        scUpdates.brokerId = dto.brokerId ? Number(dto.brokerId) : null;
      }
      if (dto.salesContractId && dto.brokerCommission !== undefined) {
        scUpdates.brokerCommission = dto.brokerCommission
          ? String(dto.brokerCommission)
          : null;
      }
      if (dto.salesContractId && dto.currencyCode !== undefined) {
        scUpdates.currencyCode = dto.currencyCode ? String(dto.currencyCode) : null;
      }
      if (Object.keys(scUpdates).length > 0) {
        await pc.update(scUpdates, { transaction: t });
      }

      // Handle items if provided
      if (Array.isArray(dto.items) && dto.items.length > 0) {
        await this.itemModel.destroy({ where: { purchaseContractId: pc.id } });
        for (const item of dto.items) {
          await this.itemModel.create({
            purchaseContractId: pc.id,
            productId: item.productId || null,
            productName: item.productName || null,
            quantity: item.quantity != null ? Number(item.quantity) : null,
            productQuality: item.productQuality || null,
            packing: item.packing || null,
            bagType: item.bagType || null,
            bagSpec: item.bagSpec || null,
            stitching: item.stitching || null,
            marking: item.marking || null,
            ratePerMt: item.ratePerMt != null ? Number(item.ratePerMt) : null,
            totalAmount:
              item.totalAmount != null ? Number(item.totalAmount) : null,
          });
        }
      }

      if (dto.salesContractId) {
        await this.reallocateSalesContractShipments(dto.salesContractId, t);
      } else if (
        Array.isArray(dto.shipmentAllocations) &&
        dto.shipmentAllocations.length > 0
      ) {
        await this.shipmentLinkModel.destroy({
          where: { purchaseContractId: pc.id },
        });
        for (const alloc of dto.shipmentAllocations) {
          if (alloc.shipmentId) {
            await this.shipmentLinkModel.create({
              purchaseContractId: pc.id,
              shipmentId: Number(alloc.shipmentId),
              purchaseContractItemId: alloc.purchaseContractItemId
                ? Number(alloc.purchaseContractItemId)
                : null,
              allocatedQuantity:
                alloc.allocatedQuantity != null
                  ? Number(alloc.allocatedQuantity)
                  : null,
            });
          }
        }
      } else if (Array.isArray(dto.shipmentIds) && dto.shipmentIds.length > 0) {
        await this.shipmentLinkModel.destroy({
          where: { purchaseContractId: pc.id },
        });
        for (const shipmentId of dto.shipmentIds) {
          await this.shipmentLinkModel.create({
            purchaseContractId: pc.id,
            shipmentId: Number(shipmentId),
          });
        }
      }

      // Add required documents
      if (
        dto.requiredDocumentTypeIds &&
        dto.requiredDocumentTypeIds.length > 0
      ) {
        for (const tdId of dto.requiredDocumentTypeIds) {
          await this.docModel.findOrCreate({
            where: { purchaseContractId: pc.id, tradeDocumentId: tdId },
            defaults: {
              purchaseContractId: pc.id,
              tradeDocumentId: tdId,
            } as any,
          });
        }
      }

      if (pc.salesContractId) {
        await this.businessTransactionService.ensureForSalesContract(
          pc.salesContractId,
          user?.userId,
          t,
        );
      }
      return pc.reload();
    });

    if (
      createdPc.status !== 'Draft' &&
      createdPc.status !== 'Cancelled' &&
      createdPc.freightRequired
    ) {
      await this.syncTransportQueue(createdPc, user);
    }
    return createdPc;
  }

  async findOne(id: number, companyId?: number): Promise<PurchaseContract> {
    const where: any = { id };
    if (companyId) where.companyId = companyId;
    const pc = await this.model.findOne({
      where,
      include: [
        { model: Partner, as: 'buyer' },
        { model: Partner, as: 'seller' },
        { model: Partner, as: 'broker' },
        { model: PaymentTerm, as: 'paymentTerm' },
        { model: ShipmentType, as: 'shipmentType' },
        {
          model: PurchaseContractItem,
          as: 'items',
          include: [{ model: Product, as: 'product' }],
        },
        {
          model: SalesContract,
          as: 'salesContract',
          include: [
            { model: Partner, as: 'buyer' },
            { model: Partner, as: 'seller' },
            { model: Partner, as: 'broker' },
            { model: ShipmentType, as: 'shipmentType' },
            { model: PaymentTerm, as: 'paymentTerm' },
            {
              model: SalesContractItem,
              as: 'items',
              include: [{ model: Product, as: 'product' }],
            },
          ],
        },
      ],
    });
    if (!pc) throw new NotFoundException('Purchase Contract not found');

    return pc;
  }

  async update(
    id: number,
    dto: UpdatePurchaseContractDto,
    user: any,
  ): Promise<PurchaseContract> {
    const pc = await this.findOne(id, user?.companyId);
    const contractType =
      String(dto.purchaseType ?? pc.purchaseType).toLowerCase() === 'mtt'
        ? 'MTT'
        : pc.salesContract?.contractType || 'Import';
    await this.validateForeignKeys(
      user?.companyId,
      dto.brokerId === undefined ? { ...dto, brokerId: pc.brokerId } : dto,
      contractType,
    );

    // Validate quantity against Sales Contract (live, always exclude this PC)
    if (pc.salesContractId) {
      let requestedQty: number | null = null;
      if (
        dto.quantity !== undefined &&
        dto.quantity !== null &&
        dto.quantity !== ''
      ) {
        requestedQty = Number(dto.quantity);
      } else if (Array.isArray(dto.items) && dto.items.length > 0) {
        requestedQty = dto.items.reduce(
          (s: number, it: any) => s + (Number(it.quantity) || 0),
          0,
        );
      }
      if (requestedQty !== null && !isNaN(requestedQty)) {
        await this.validateQuantityAgainstSalesContract(
          pc.salesContractId,
          id,
          requestedQty,
        );
      }
    }

    const {
      shipmentIds,
      shipmentAllocations,
      items,
      shipmentScheduleData,
      ...updateData
    } = dto;

    const sanitizeData: any = {};
    const requestedStatus = updateData.status;
    if (updateData.purchaseType !== undefined)
      sanitizeData.purchaseType = updateData.purchaseType
        ? String(updateData.purchaseType)
        : pc.purchaseType;
    if (updateData.contractNumber !== undefined)
      sanitizeData.contractNumber = updateData.contractNumber
        ? String(updateData.contractNumber)
        : pc.contractNumber;
    if (updateData.buyerId !== undefined)
      sanitizeData.buyerId = updateData.buyerId
        ? Number(updateData.buyerId)
        : null;
    if (updateData.sellerId !== undefined)
      sanitizeData.sellerId = updateData.sellerId
        ? Number(updateData.sellerId)
        : null;
    if (updateData.sellerContractNo !== undefined)
      sanitizeData.sellerContractNo = updateData.sellerContractNo
        ? String(updateData.sellerContractNo)
        : null;
    if (updateData.paymentTermId !== undefined)
      sanitizeData.paymentTermId = updateData.paymentTermId
        ? Number(updateData.paymentTermId)
        : null;
    if (updateData.shipmentTypeId !== undefined)
      sanitizeData.shipmentTypeId = updateData.shipmentTypeId
        ? Number(updateData.shipmentTypeId)
        : null;
    if (updateData.paymentTermsText !== undefined)
      sanitizeData.paymentTermsText = updateData.paymentTermsText
        ? String(updateData.paymentTermsText)
        : null;
    if (updateData.advancePercent !== undefined)
      sanitizeData.advancePercent =
        updateData.advancePercent != null
          ? Number(updateData.advancePercent)
          : null;
    if (updateData.balancePercent !== undefined)
      sanitizeData.balancePercent =
        updateData.balancePercent != null
          ? Number(updateData.balancePercent)
          : null;
    if (updateData.penaltyPercent !== undefined)
      sanitizeData.penaltyPercent =
        updateData.penaltyPercent != null
          ? Number(updateData.penaltyPercent)
          : null;
    if (updateData.contractDate !== undefined)
      sanitizeData.contractDate = updateData.contractDate
        ? String(updateData.contractDate)
        : null;
    if (updateData.paymentDueDate !== undefined)
      sanitizeData.paymentDueDate = updateData.paymentDueDate
        ? String(updateData.paymentDueDate)
        : null;
    else if (updateData.contractDate)
      sanitizeData.paymentDueDate = this.calculatePaymentDueDate(
        updateData.contractDate,
      );
    if (updateData.unloadingDate !== undefined)
      sanitizeData.unloadingDate = updateData.unloadingDate
        ? String(updateData.unloadingDate)
        : null;
    if (updateData.brokerId !== undefined)
      sanitizeData.brokerId = updateData.brokerId
        ? Number(updateData.brokerId)
        : null;
    if (updateData.brokerCommission !== undefined)
      sanitizeData.brokerCommission = updateData.brokerCommission
        ? String(updateData.brokerCommission)
        : null;
    if (updateData.dispatchDate !== undefined)
      sanitizeData.dispatchDate = updateData.dispatchDate
        ? String(updateData.dispatchDate)
        : null;
    if (updateData.dispatchToDate !== undefined)
      sanitizeData.dispatchToDate = updateData.dispatchToDate
        ? String(updateData.dispatchToDate)
        : null;
    if (updateData.notes !== undefined)
      sanitizeData.notes = updateData.notes ? String(updateData.notes) : null;
    if (updateData.terms !== undefined)
      sanitizeData.terms = Array.isArray(updateData.terms)
        ? updateData.terms
        : [];
    if (updateData.quantity !== undefined)
      sanitizeData.quantity =
        updateData.quantity != null ? String(updateData.quantity) : null;
    if (updateData.productQuality !== undefined)
      sanitizeData.productQuality = updateData.productQuality
        ? String(updateData.productQuality)
        : null;
    if (updateData.packing !== undefined)
      sanitizeData.packing = updateData.packing
        ? String(updateData.packing)
        : null;
    if (updateData.bagType !== undefined)
      sanitizeData.bagType = updateData.bagType
        ? String(updateData.bagType)
        : null;
    if (updateData.bagSpec !== undefined)
      sanitizeData.bagSpec = updateData.bagSpec
        ? String(updateData.bagSpec)
        : null;
    if (updateData.stitching !== undefined)
      sanitizeData.stitching = updateData.stitching
        ? String(updateData.stitching)
        : null;
    if (updateData.marking !== undefined)
      sanitizeData.marking = updateData.marking
        ? String(updateData.marking)
        : null;
    if (updateData.currencyCode !== undefined)
      sanitizeData.currencyCode = updateData.currencyCode
        ? String(updateData.currencyCode)
        : null;
    if (updateData.deliveryPlace !== undefined)
      sanitizeData.deliveryPlace = updateData.deliveryPlace
        ? String(updateData.deliveryPlace)
        : null;

    const effectiveShipmentTypeId =
      updateData.shipmentTypeId !== undefined
        ? (updateData.shipmentTypeId ? Number(updateData.shipmentTypeId) : null)
        : pc.shipmentTypeId;
    if (effectiveShipmentTypeId) {
      const st = await ShipmentType.findOne({
        where: {
          id: effectiveShipmentTypeId,
          companyId: pc.companyId || user?.companyId,
        },
      });
      if (st) {
        if (pc.salesContractId) {
          const sc = await this.salesContractModel.findByPk(pc.salesContractId, {
            include: [{ model: ShipmentType, as: 'shipmentType' }],
          });
          const scSt = (sc as any)?.shipmentType || null;
          const freightRes = evaluateFreightRequired(st, scSt);
          sanitizeData.freightRequired = freightRes.freightRequired;
          if (!freightRes.freightRequired) {
            sanitizeData.deliveryPlace = null;
          } else if (updateData.deliveryPlace !== undefined) {
            sanitizeData.deliveryPlace = updateData.deliveryPlace
              ? String(updateData.deliveryPlace)
              : null;
          }
        } else {
          if (st.purchaseContractDeliveryPlaceRequired === false) {
            sanitizeData.deliveryPlace = null;
          }
          sanitizeData.freightRequired = evaluateFreightRequired(
            st,
            null,
          ).freightRequired;
        }

      }
    }

    if (updateData.placeOfLoading !== undefined)
      sanitizeData.placeOfLoading = updateData.placeOfLoading
        ? String(updateData.placeOfLoading)
        : null;
    if (updateData.loadingCountry !== undefined)
      sanitizeData.loadingCountry = updateData.loadingCountry
        ? String(updateData.loadingCountry)
        : null;
    if (
      sanitizeData.quantity === undefined &&
      Array.isArray(items) &&
      items.length > 0
    ) {
      const itemTotal = items.reduce(
        (sum: number, it: any) => sum + (Number(it.quantity) || 0),
        0,
      );
      sanitizeData.quantity = String(itemTotal);
    }

    await pc.update({ ...sanitizeData, updatedBy: user?.userId });

    // Handle items update
    if (Array.isArray(items)) {
      await this.itemModel.destroy({ where: { purchaseContractId: id } });
      for (const item of items) {
        await this.itemModel.create({
          purchaseContractId: id,
          productId: item.productId ? Number(item.productId) : null,
          productName: item.productName || null,
          quantity:
            item.quantity != null
              ? Number(item.quantity)
              : sanitizeData.quantity
                ? Number(sanitizeData.quantity)
                : null,
          productQuality: item.productQuality || null,
          packing: item.packing || null,
          bagType: item.bagType || null,
          bagSpec: item.bagSpec || null,
          stitching: item.stitching || null,
          marking: item.marking || null,
          ratePerMt: item.ratePerMt != null ? Number(item.ratePerMt) : null,
          totalAmount:
            item.totalAmount != null ? Number(item.totalAmount) : null,
        });
      }
    } else if (pc.salesContractId && sanitizeData.quantity !== undefined) {
      const newQty = Number(sanitizeData.quantity);
      await this.itemModel.update(
        { quantity: !isNaN(newQty) ? newQty : null },
        { where: { purchaseContractId: id } },
      );
    }

    // Reallocate shipments across all active Purchase Contracts of this Sales Contract
    if (pc.salesContractId) {
      await this.reallocateSalesContractShipments(pc.salesContractId);
    } else if (Array.isArray(shipmentAllocations)) {
      await this.shipmentLinkModel.destroy({
        where: { purchaseContractId: id },
      });
      for (const alloc of shipmentAllocations) {
        if (alloc.shipmentId) {
          await this.shipmentLinkModel.create({
            purchaseContractId: id,
            shipmentId: Number(alloc.shipmentId),
            purchaseContractItemId: alloc.purchaseContractItemId
              ? Number(alloc.purchaseContractItemId)
              : null,
            allocatedQuantity:
              alloc.allocatedQuantity != null
                ? Number(alloc.allocatedQuantity)
                : null,
          });
        }
      }
    } else if (Array.isArray(shipmentIds)) {
      const ids = shipmentIds.map(Number).filter((n) => !isNaN(n));
      await this.shipmentLinkModel.destroy({
        where: {
          purchaseContractId: id,
          shipmentId: { [Op.notIn]: ids.length > 0 ? ids : [-1] },
        },
      });
      for (const sId of ids) {
        await this.shipmentLinkModel.findOrCreate({
          where: { purchaseContractId: id, shipmentId: sId },
          defaults: { purchaseContractId: id, shipmentId: sId } as any,
        });
      }
    }

    if (shipmentScheduleData && typeof shipmentScheduleData === 'object') {
      for (const [shipmentIdStr, data] of Object.entries(
        shipmentScheduleData,
      )) {
        const sId = Number(shipmentIdStr);
        if (!isNaN(sId) && data) {
          const itemData: any = data;
          const sUpdate: any = {};
          if (
            itemData.purchaseRate !== undefined &&
            itemData.purchaseRate !== ''
          )
            sUpdate.purchaseRate = Number(itemData.purchaseRate);
          if (itemData.forex !== undefined && itemData.forex !== '')
            sUpdate.forex = Number(itemData.forex);
          if (itemData.freight !== undefined && itemData.freight !== '')
            sUpdate.freight = Number(itemData.freight);
          if (itemData.remarks !== undefined)
            sUpdate.remarks = itemData.remarks;

          if (Object.keys(sUpdate).length > 0) {
            await this.salesShipmentModel.update(sUpdate, {
              where: { id: sId },
            });
          }
        }
      }
    }

    if (requestedStatus !== undefined) {
      const nextStatus = String(requestedStatus);
      await this.sequelize.transaction(async (transaction) => {
        if (pc.salesContractId) {
          await this.businessTransactionService.ensureForSalesContract(
            pc.salesContractId,
            user?.userId,
            transaction,
          );
        }
        await pc.update(
          { status: nextStatus, updatedBy: user?.userId },
          { transaction },
        );
        if (!pc.salesContractId) {
          // Standalone MTT contracts are not linked to a Sales Contract or Enquiry.
        }
      });
    } else {
      // Standalone MTT updates do not create or attach an Enquiry.
    }
    await this.activityService.log(
      id,
      PC_ACTIONS.PC_UPDATED,
      `Purchase Contract updated`,
      user?.userId,
    );
    const updatedPc = await pc.reload();
    if (
      updatedPc.status !== 'Draft' &&
      updatedPc.status !== 'Cancelled' &&
      updatedPc.freightRequired
    ) {
      await this.syncTransportQueue(updatedPc, user);
    }
    return updatedPc;
  }

  private async syncTransportQueue(pc: PurchaseContract, user: any) {
    try {
      if (
        !pc ||
        pc.status === 'Draft' ||
        pc.status === 'Cancelled' ||
        !pc.freightRequired ||
        !pc.salesContractId
      ) {
        return;
      }

      const LogisticsModel = this.sequelize.models.Logistics as any;
      const EnquiryModel = this.sequelize.models.Enquiry as any;
      const LogisticsRouteModel = this.sequelize.models.LogisticsRoute as any;

      if (!LogisticsModel || !EnquiryModel) return;

      let enquiryId: string | null = null;
      let enquiry: any = null;
      let sc: any = null;

      if (pc.salesContractId) {
        sc = await this.salesContractModel.findByPk(pc.salesContractId, {
          attributes: [
            'id',
            'shipmentTypeId',
            'enquiryId',
            'businessTransactionId',
            'destinationLocationName',
            'portOfDischarge',
            'deliveryPlace',
            'contractType',
            'originTransportMode',
            'originCountry',
            'destinationCountry',
          ],
        });
        if (sc?.enquiryId) {
          enquiryId = sc.enquiryId;
        }
      }

      const purchaseShipmentType: any =
        (pc as any).shipmentType ||
        (pc.shipmentTypeId
          ? await this.sequelize.models.ShipmentType.findByPk(pc.shipmentTypeId)
          : null);
      const salesShipmentType: any = sc?.shipmentTypeId
        ? await this.sequelize.models.ShipmentType.findByPk(sc.shipmentTypeId)
        : null;
      const freightRequired = evaluateFreightRequired(
        purchaseShipmentType,
        salesShipmentType,
      ).freightRequired;

      if (!enquiryId && pc.businessTransactionId) {
        const enq = await EnquiryModel.findOne({
          where: {
            businessTransactionId: pc.businessTransactionId,
            ...(pc.companyId ? { companyId: pc.companyId } : {}),
          },
          attributes: [
            'id',
            'businessTransactionId',

            'shipmentMode',
            'originCountryId',
            'destinationCountry',
          ],
        });
        if (enq) {
          enquiryId = enq.id;
          enquiry = enq;
        }
      } else if (enquiryId) {
        enquiry = await EnquiryModel.findByPk(enquiryId, {
          attributes: [
            'id',
            'businessTransactionId',

            'shipmentMode',
            'originCountryId',
            'destinationCountry',
          ],
        });
      }

      // If standalone MTT or no existing enquiry, ensure an enquiry record exists for Transport Management
      if (!enquiryId) {
        const count = await EnquiryModel.count({
          where: { companyId: pc.companyId || 1 },
        });
        const enquiryNo = `ENQ-PC-${String(count + 1001).padStart(6, '0')}`;
        const firstItem = await this.itemModel.findOne({
          where: { purchaseContractId: pc.id },
          order: [['id', 'ASC']],
        });
        const partner = await Partner.findByPk(pc.buyerId || pc.sellerId);
        const newEnq = await EnquiryModel.create({
          enquiryNo,
          enquiryDate: new Date(),
          companyId: pc.companyId || 1,
          partnerRoleId: partner?.partnerRoleId || 11,
          partnerId: pc.buyerId || pc.sellerId || 1,
          productId: firstItem?.productId || 1,
          quantity: pc.quantity
            ? Number(pc.quantity)
            : firstItem?.quantity
              ? Number(firstItem.quantity)
              : 1,
          businessTransactionId: null,
          status: 'CONFIRMED',
          freightRequired,
        });
        enquiryId = newEnq.id;
        enquiry = newEnq;
      }

      // Prevent duplicate records for the same Purchase Contract
      let logistics = await LogisticsModel.findOne({
        where: {
          [Op.or]: [
            { purchaseContractId: pc.id },
            ...(enquiryId ? [{ enquiryId }] : []),
          ],
          ...(pc.companyId ? { companyId: pc.companyId } : {}),
        },
      });
      const loadingPoint =
        formatLogisticsLocation(pc.placeOfLoading, pc.loadingCountry) ||
        null;

      if (logistics) {
        // Update existing queue record with the latest Purchase Contract values
        await logistics.update({
          purchaseContractId: pc.id,
          businessTransactionId:
            pc.businessTransactionId ||
            enquiry?.businessTransactionId ||
            logistics.businessTransactionId,
          updatedBy: user?.userId,
        });

        // Synchronize Route (Origin: PC Place of Loading, Destination: Linked SC Delivery Place)
        const scDest =
          sc?.destinationLocationName ||
          sc?.portOfDischarge ||
          sc?.deliveryPlace ||
          pc.deliveryPlace ||
          '—';
        if (LogisticsRouteModel) {
          const routes = await LogisticsRouteModel.findAll({
            where: { logisticsId: logistics.id },
          });
          if (routes && routes.length > 0) {
            await LogisticsRouteModel.update(
              {
                origin: loadingPoint || undefined,
                destination: scDest !== '—' ? scDest : undefined,
              },
              { where: { logisticsId: logistics.id } },
            );
          } else if (loadingPoint || scDest !== '—') {
            await LogisticsRouteModel.create({
              logisticsId: logistics.id,
              origin: loadingPoint || '—',
              destination: scDest,
            });
          }
        }
      } else {
        // Automatically create a new Transport Management queue record on Save & Activate
        await this.sequelize.query(
          `CREATE SEQUENCE IF NOT EXISTS logistics_no_seq START 1;`,
        );
        const [seqRes]: any = await this.sequelize.query(
          `SELECT nextval('logistics_no_seq')`,
          { type: QueryTypes.SELECT } as any,
        );
        const nextVal = parseInt(
          seqRes?.nextval ?? seqRes?.[0]?.nextval ?? '1',
          10,
        );
        const currentYear = new Date().getFullYear();
        const logisticsNumber = `LOG/${currentYear}/${String(nextVal).padStart(6, '0')}`;

        // Determine Mode: Domestic ONLY if BOTH Origin AND Destination are India/domestic
        const originStr = (
          pc.loadingCountry ||
          pc.placeOfLoading ||
          enquiry?.originCountryId ||
          ''
        )
          .trim()
          .toLowerCase();
        const destStr = (pc.deliveryPlace || enquiry?.destinationCountry || '')
          .trim()
          .toLowerCase();

        let mode = 'International';
        const isOriginIndia = originStr.includes('india');
        const isDestIndia = destStr.includes('india');

        if (originStr && destStr) {
          if (isOriginIndia && isDestIndia) {
            mode = 'Domestic';
          } else if (isOriginIndia && !isDestIndia) {
            mode = 'Export';
          } else if (!isOriginIndia && isDestIndia) {
            mode = 'Import';
          } else {
            mode = 'Merchant Export';
          }
        }

        let transportMode = 'Road';
        if (enquiry?.shipmentMode === 'SHIP') transportMode = 'Sea';
        else if (enquiry?.shipmentMode === 'RAIL') transportMode = 'Rail';

        if (pc.salesContractId && this.sequelize.models.SalesContract) {
          const linkedSc: any =
            await this.sequelize.models.SalesContract.findByPk(
              pc.salesContractId,
              {
                attributes: [
                  'contractType',
                  'originTransportMode',
                  'originCountry',
                  'destinationCountry',
                ],
              },
            );
          if (linkedSc) {
            if (linkedSc.contractType === 'Export') mode = 'Export';
            else if (linkedSc.contractType === 'MTT') mode = 'Merchant Export';
            else if (linkedSc.contractType === 'Domestic') mode = 'Domestic';
            else if (
              linkedSc.originCountry &&
              linkedSc.destinationCountry &&
              linkedSc.originCountry !== linkedSc.destinationCountry
            ) {
              mode = 'International';
            }
            if (linkedSc.originTransportMode) {
              const ot = linkedSc.originTransportMode.toLowerCase();
              if (ot === 'sea') transportMode = 'Sea';
              else if (ot === 'rail') transportMode = 'Rail';
              else if (ot === 'air') transportMode = 'Air';
              else if (ot === 'road') transportMode = 'Road';
            }
          }
        }

        logistics = await LogisticsModel.create({
          logisticsNumber,
          enquiryId,
          purchaseContractId: pc.id,
          businessTransactionId:
            pc.businessTransactionId || enquiry?.businessTransactionId || null,
          companyId: pc.companyId || user?.companyId,
          mode,
          transportMode,
          status: 'Pending',
          isViewed: false,
          createdBy: user?.userId,
          updatedBy: user?.userId,
        });

        if (LogisticsRouteModel) {
          const scDest =
            sc?.destinationLocationName ||
            sc?.portOfDischarge ||
            sc?.deliveryPlace ||
            pc.deliveryPlace ||
            '—';
          await LogisticsRouteModel.create({
            logisticsId: logistics.id,
            origin: loadingPoint || '—',
            destination: scDest,
          });
        }

        // Auto Route Source Mapping: update child shipments origin & destination
        if (loadingPoint) {
          try {
            const scDest =
              sc?.destinationLocationName ||
              sc?.portOfDischarge ||
              sc?.deliveryPlace ||
              null;
            const links = await this.shipmentLinkModel.findAll({
              where: { purchaseContractId: pc.id },
              attributes: ['shipmentId'],
            });
            const linkedShipmentIds = links.map((l) => l.shipmentId);
            if (linkedShipmentIds.length > 0) {
              await this.salesShipmentModel.update(
                {
                  origin: loadingPoint,
                  ...(scDest ? { destination: scDest } : {}),
                },
                { where: { id: { [Op.in]: linkedShipmentIds } } },
              );
            } else if (pc.salesContractId) {
              await this.salesShipmentModel.update(
                {
                  origin: loadingPoint,
                  ...(scDest ? { destination: scDest } : {}),
                },
                { where: { salesContractId: pc.salesContractId } },
              );
            }
          } catch (syncErr) {
            console.warn(
              'Could not sync shipment route fields for PC:',
              syncErr,
            );
          }
        }
      }
    } catch (err) {
      console.error(
        'Failed to sync transport queue for purchase contract:',
        err,
      );
    }
  }

  async updateStatus(
    id: number,
    dto: UpdatePurchaseContractStatusDto,
    user: any,
  ): Promise<PurchaseContract> {
    const pc = await this.findOne(id, user?.companyId);
    const currentStatus = pc.status;
    const nextStatus = dto.status;

    const allowed = STATUS_TRANSITIONS[currentStatus] || [];
    if (!allowed.includes(nextStatus)) {
      throw new BadRequestException(
        `Invalid status transition: "${currentStatus}" → "${nextStatus}". ` +
          `Allowed transitions: ${allowed.join(', ') || 'none'}`,
      );
    }

    // Guard: Cannot move to Completed unless all linked shipments are Delivered
    if (nextStatus === 'Completed') {
      const links = await this.shipmentLinkModel.findAll({
        where: { purchaseContractId: id },
        include: [
          {
            model: SalesContractShipment,
            as: 'shipment',
            attributes: ['status'],
          },
        ],
      });

      if (links.length === 0) {
        throw new BadRequestException(
          'Cannot complete a Purchase Contract with no linked shipments',
        );
      }

      const notDelivered = links.filter(
        (l) => l.shipment?.status !== 'Delivered',
      );
      if (notDelivered.length > 0) {
        throw new BadRequestException(
          `Cannot complete: ${notDelivered.length} shipment(s) are not yet Delivered`,
        );
      }
    }

    // Guard: At least one shipment needed to move out of Draft
    if (currentStatus === 'Draft' && nextStatus !== 'Cancelled') {
      const count = await this.shipmentLinkModel.count({
        where: { purchaseContractId: id },
      });
      const standaloneMtt =
        pc.purchaseType === 'MTT' && pc.salesContractId == null;
      if (count === 0 && !standaloneMtt) {
        throw new BadRequestException(
          'Cannot advance a Purchase Contract with no linked shipments',
        );
      }
    }

    await this.sequelize.transaction(async (transaction) => {
      if (pc.salesContractId) {
        await this.businessTransactionService.ensureForSalesContract(
          pc.salesContractId,
          user?.userId,
          transaction,
        );
      }
      await pc.update(
        { status: nextStatus, updatedBy: user?.userId },
        { transaction },
      );
      if (pc.salesContractId && nextStatus === 'Cancelled') {
        await this.shipmentLinkModel.destroy({
          where: { purchaseContractId: id },
          transaction,
        });
        await this.reallocateSalesContractShipments(
          pc.salesContractId,
          transaction,
        );
      }
      if (
        pc.salesContractId &&
        currentStatus === 'Cancelled' &&
        nextStatus === 'Draft'
      ) {
        const quantity = this.getPcQuantity(pc);
        await this.validateQuantityAgainstSalesContract(
          pc.salesContractId,
          id,
          quantity,
        );
        await this.reallocateSalesContractShipments(
          pc.salesContractId,
          transaction,
        );
      }
      if (!pc.salesContractId) {
        // Standalone MTT contracts are not linked to a Sales Contract or Enquiry.
      }
    });

    await this.activityService.log(
      id,
      PC_ACTIONS.STATUS_CHANGED,
      `Status changed: "${currentStatus}" → "${nextStatus}"`,
      user?.userId,
      { from: currentStatus, to: nextStatus },
    );

    const reloadedPc = await pc.reload();
    if (
      nextStatus !== 'Draft' &&
      nextStatus !== 'Cancelled' &&
      reloadedPc.freightRequired
    ) {
      await this.syncTransportQueue(reloadedPc, user);
    }
    return reloadedPc;
  }

  async clearDrafts(user: any): Promise<{ count: number }> {
    const where: any = { status: 'Draft' };
    if (user?.companyId) where.companyId = user.companyId;

    where.businessTransactionId = null;
    const count = await this.model.destroy({ where });
    return { count };
  }

  async remove(id: number, user: any): Promise<{ success: boolean }> {
    const pc = await this.findOne(id, user?.companyId);
    if (!['Draft', 'Cancelled'].includes(pc.status)) {
      throw new BadRequestException(
        'Only Draft or Cancelled Purchase Contracts can be deleted',
      );
    }
    await this.sequelize.transaction(async (transaction) => {
      await pc.update(
        { status: 'Cancelled', updatedBy: user?.userId },
        { transaction },
      );
      if (pc.salesContractId) {
        await this.shipmentLinkModel.destroy({
          where: { purchaseContractId: id },
          transaction,
        });
        await this.reallocateSalesContractShipments(
          pc.salesContractId,
          transaction,
        );
      }
    });
    return { success: true };
  }
}
