import { Injectable, NotFoundException, BadRequestException, Optional, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, Transaction } from 'sequelize';
import { ExportInvoice } from '../models/export-invoice.model';
import { ExportInvoiceSequence } from '../models/export-invoice-sequence.model';
import { ExportInvoiceStuffingGroup } from '../models/export-invoice-stuffing-group.model';
import { BankDetailsProviderService } from './bank-details-provider.service';
import { InvoiceNumberService } from './invoice-number.service';
import { SignatureProviderService } from './signature-provider.service';
import { convertAmountToWords } from '../utils/amount-in-words.util';
import { CreateExportInvoiceDto } from '../dto/create-export-invoice.dto';
import { UpdateExportInvoiceDto } from '../dto/update-export-invoice.dto';
import { QueryExportInvoiceDto } from '../dto/query-export-invoice.dto';

import { SalesContractShipment } from '../../sales-contracts/models/sales-contract-shipment.model';
import { SalesContract } from '../../sales-contracts/models/sales-contract.model';
import { SalesContractItem } from '../../sales-contracts/models/sales-contract-item.model';
import { ShipmentStuffing } from '../../sales-contracts/models/shipment-stuffing.model';
import { StuffingExecutionGroup } from '../../sales-contracts/models/stuffing-execution-group.model';
import { StuffingExecutionGroupItem } from '../../sales-contracts/models/stuffing-execution-group-item.model';
import { ShipmentType } from '../../masters/shipment-type/shipment-type.model';
import { Partner } from '../../masters/partner/partner.model';
import { Product } from '../../masters/product/product.model';
import { BagType } from '../../masters/bag-specs/models/bag-type.model';
import { PackingType } from '../../masters/bag-specs/models/packing-type.model';
import { BagSpecification } from '../../masters/bag-specs/models/bag-specification.model';
import { normalizeTransportMode } from '../../sales-contracts/utils/quantity-description.util';
import { Company } from '../../companies/models/company.model';
import { PaymentTerm } from '../../masters/payment-term/payment-term.model';
import { PurchaseContract } from '../../purchase-contracts/models/purchase-contract.model';
import { PurchaseContractShipment } from '../../purchase-contracts/models/purchase-contract-shipment.model';
import { BusinessTransaction } from '../../system/models/business-transaction.model';
import {
  isBusinessReferenceSearch,
  resolveBusinessTransactionId,
} from '../../system/utils/business-reference-query.util';

function getBagWeightKg(item: any): number {
  const specificationWeight = Number(item?.bagSpecification?.size);
  if (Number.isFinite(specificationWeight) && specificationWeight > 0) {
    return specificationWeight;
  }

  const packingTypeName = String(
    item?.packingType?.name || item?.bagSpecification?.packingType?.name || '',
  );
  const weightMatch = packingTypeName.match(
    /(\d+(?:[.,]\d+)?)\s*(?:KG|KGS|KILOGRAMS?)/i,
  );
  if (!weightMatch) return 0;

  const weight = Number(weightMatch[1].replace(',', '.'));
  return Number.isFinite(weight) && weight > 0 ? weight : 0;
}

@Injectable()
export class ExportInvoicesService {
  private readonly logger = new Logger(ExportInvoicesService.name);

  constructor(
    @InjectModel(ExportInvoice)
    private readonly invoiceModel: typeof ExportInvoice,
    @InjectModel(SalesContractShipment)
    private readonly shipmentModel: typeof SalesContractShipment,
    @InjectModel(SalesContract)
    private readonly contractModel: typeof SalesContract,
    @InjectModel(ShipmentStuffing)
    private readonly stuffingModel: typeof ShipmentStuffing,
    @InjectModel(PurchaseContract)
    private readonly purchaseContractModel: typeof PurchaseContract,
    private readonly bankProvider: BankDetailsProviderService,
    private readonly invoiceNumberService: InvoiceNumberService,
    private readonly signatureProvider: SignatureProviderService,
    @Optional()
    @InjectModel(StuffingExecutionGroup)
    private readonly stuffingGroupModel?: typeof StuffingExecutionGroup,
    @Optional()
    @InjectModel(StuffingExecutionGroupItem)
    private readonly stuffingGroupItemModel?: typeof StuffingExecutionGroupItem,
    @Optional()
    @InjectModel(ExportInvoiceStuffingGroup)
    private readonly invoiceStuffingGroupModel?: typeof ExportInvoiceStuffingGroup,
  ) {}

  /**
   * Resolves the 5-digit suffix code used in Export Invoice Numbers (EXP-{SEQ}-{CODE}).
   * Uses the Sales Contract's independent exportCommercialCode when present so non-numeric
   * contract numbers (e.g. AA.12627) stay solely on Seller Order No.
   */
  private resolveExportCommercialCode(
    contract?: {
      exportCommercialCode?: string | null;
      contractNumber?: string | null;
    } | null,
    fallbackContractNumber?: string | null,
  ): string {
    const commercialCode = String(contract?.exportCommercialCode || '').trim();
    if (commercialCode) {
      return commercialCode;
    }
    const contractNo = String(
      contract?.contractNumber || fallbackContractNumber || '',
    ).trim();
    if (contractNo) {
      return contractNo;
    }
    return 'SC000000';
  }

  private resolveItemOrigins(contract?: any): string {
    const origins = Array.isArray(contract?.items)
      ? contract.items
          .map((item: any) => String(item?.origin || '').trim())
          .filter((origin: string, index: number, all: string[]) =>
            Boolean(origin) &&
            all.findIndex(
              (candidate) =>
                candidate.toLocaleLowerCase() === origin.toLocaleLowerCase(),
            ) === index,
          )
          .map((origin: string) => origin.toUpperCase())
      : [];

    return origins.join(', ');
  }

  private resolveStuffingTransport(
    stuffingRecords: any[],
    contract?: any,
  ): {
    mode: string;
    carriageBy: string;
    vessel: string;
    voyage: string;
  } {
    const record = stuffingRecords.find((item) => item) || null;
    const overrides = record?.freightOverrides || {};
    const autoData =
      record?.autoPopulatedData &&
      typeof record.autoPopulatedData === 'object'
        ? record.autoPopulatedData
        : {};
    const hasTrucks = stuffingRecords.some(
      (item) =>
        Array.isArray(item?.trucks) &&
        item.trucks.some((truck: any) => String(truck?.truckNo || '').trim()),
    );
    const rawMode = String(
      overrides.shipmentMode ||
      (hasTrucks
        ? 'ROAD'
        : autoData.transportMode ||
          contract?.originTransportMode ||
          contract?.transportMode ||
          ''),
    ).trim();
    const mode = normalizeTransportMode(rawMode);

    let carriageBy = 'ROAD';
    if (mode === 'SEA' || mode === 'BULK' || mode === 'OTHER') {
      carriageBy = 'SHIP';
    } else if (mode === 'RAIL') {
      carriageBy = 'RAIL';
    } else if (mode === 'AIR') {
      carriageBy = 'AIR';
    }

    return {
      mode,
      carriageBy,
      vessel: String(overrides.vessel || autoData.vessel || '').trim(),
      voyage: String(overrides.voyage || autoData.voyage || '').trim(),
    };
  }

  /**
   * Initializes Export Invoice data automatically mapped from ERP:
   * Sales Contract -> Purchase Contract -> Shipment -> Stuffing Execution -> Invoice
   */
  async initFromShipment(shipmentId: number, user?: any) {
    const shipment = await this.shipmentModel.findByPk(shipmentId, {
      include: [
        {
          model: SalesContract,
          as: 'salesContract',
          include: [
            { model: Partner, as: 'buyer' },
            { model: Partner, as: 'seller' },
            { model: Company, as: 'company' },
            { model: PaymentTerm, as: 'paymentTerm' },
            {
              model: SalesContractItem,
              as: 'items',
              include: [
                { model: Product, as: 'product' },
                { model: BagType, as: 'bagType' },
                { model: PackingType, as: 'packingType' },
                {
                  model: BagSpecification,
                  as: 'bagSpecification',
                  include: [
                    { model: BagType, as: 'bagType' },
                    { model: PackingType, as: 'packingType' },
                  ],
                },
              ],
            },
          ],
        },
        {
          model: ShipmentStuffing,
          as: 'stuffingExecution',
        },
        {
          model: BusinessTransaction,
          as: 'businessTransaction',
        },
        {
          model: Company,
          as: 'company',
        },
      ],
    });

    if (!shipment) {
      throw new NotFoundException(`Shipment #${shipmentId} not found`);
    }

    const contract = shipment.salesContract;
    if (!contract) {
      throw new BadRequestException(
        `Shipment #${shipmentId} has no associated Sales Contract`,
      );
    }

    // 1. Trace Purchase Contract for Place of Loading
    let purchaseContract: any = null;
    let placeOfLoading = '';

    try {
      const pcShipmentLink: any = await PurchaseContractShipment.findOne({
        where: { shipmentId: shipment.id },
      });
      if (pcShipmentLink?.purchaseContractId) {
        purchaseContract = await this.purchaseContractModel.findByPk(
          pcShipmentLink.purchaseContractId,
        );
      } else if (contract.id) {
        purchaseContract = await this.purchaseContractModel.findOne({
          where: { salesContractId: contract.id },
          order: [['updatedAt', 'DESC']],
        });
      }

      if (purchaseContract?.placeOfLoading) {
        placeOfLoading = purchaseContract.placeOfLoading;
      }
    } catch (e) {
      this.logger.warn(`Could not trace Purchase Contract for shipment #${shipmentId}: ${e.message}`);
    }

    if (!placeOfLoading) {
      placeOfLoading =
        contract.originLocationName ||
        contract.portOfLoading ||
        contract.originCountry ||
        '';
    }

    // 2. Fetch or retrieve Stuffing Execution data
    let stuffing: ShipmentStuffing | null = shipment.stuffingExecution;
    if (!stuffing) {
      stuffing = await this.stuffingModel.findOne({
        where: { shipmentId: shipment.id },
      });
    }

    // Dynamic truck numbers from Stuffing Execution
    const truckSet = new Set<string>();
    const containerSet = new Set<string>();

    if (stuffing) {
      if (Array.isArray(stuffing.trucks)) {
        stuffing.trucks.forEach((t: any) => {
          if (t?.truckNo?.trim()) truckSet.add(t.truckNo.trim());
        });
      }
      if (Array.isArray(stuffing.containers)) {
        stuffing.containers.forEach((c: any) => {
          if (c?.containerNo?.trim()) containerSet.add(c.containerNo.trim());
        });
      }
    }

    const truckNumbers = Array.from(truckSet);
    const containerNumbers = Array.from(containerSet);
    const stuffingTransport = this.resolveStuffingTransport(
      stuffing ? [stuffing] : [],
      contract,
    );
    const isShipMovement =
      stuffingTransport.mode === 'SEA' ||
      stuffingTransport.mode === 'BULK' ||
      stuffingTransport.mode === 'OTHER';
    const resolvedTruckNumbers = isShipMovement ? [] : truckNumbers;
    const resolvedContainerNumbers = containerNumbers;

    // 3. Parties Mapping
    // Seller: Sales Contract Seller
    const sellerPartner = contract.seller;
    const company = shipment.company || contract.company;
    const sellerDetails = {
      name:
        sellerPartner?.entityName ||
        company?.legalName ||
        company?.name ||
        'AGRICOM IMPEX',
      address:
        sellerPartner?.address ||
        (company?.name?.toUpperCase().includes('AGRICOM') || company?.legalName?.toUpperCase().includes('AGRICOM')
          ? '202, 2ND FLOOR,\nAMALTAS APPT, RAJNAGAR,\nNAGPUR, MAHARASHTRA 440013\nMAHARASHTRA , INDIA'
          : (company?.address
              ? [company?.address, company?.city, company?.state, company?.country, company?.pincode]
                  .filter(Boolean)
                  .join(', ')
              : '202, 2ND FLOOR,\nAMALTAS APPT, RAJNAGAR,\nNAGPUR, MAHARASHTRA 440013\nMAHARASHTRA , INDIA')),
      country: sellerPartner?.country || company?.country || contract.originCountry || 'INDIA',
      taxId: sellerPartner?.taxId || company?.taxNumber || 'I.E.C. NO.0307027422',
      contactEmail: sellerPartner?.contactEmail || company?.email || '',
      phone: company?.phone || '',
    };

    // Consignee: Sales Contract Buyer
    const buyerPartner = contract.buyer;
    const consigneeDetails = {
      name: buyerPartner?.entityName || 'Consignee Name',
      address:
        buyerPartner?.address ||
        buyerPartner?.loadingAddress ||
        [buyerPartner?.city, buyerPartner?.country].filter(Boolean).join(', ') ||
        '',
      country: buyerPartner?.country || contract.destinationCountry || '',
      taxId: buyerPartner?.taxId || '',
      contactEmail: buyerPartner?.contactEmail || '',
      phone: buyerPartner?.contacts?.[0]?.phone || '',
    };

    // Notify Party: Same as Buyer by default
    const notifyPartyDetails = {
      ...consigneeDetails,
    };

    // 4. Goods Table Data Mapping
    const contractItems = contract.items || [];
    const goodsItems = contractItems.map((item: any, idx: number) => {
      const product = item.product || {};
      const packing = String(item.packingType?.name || '').trim();
      const bagType = String(
        item.bagType?.name || item.bagSpecification?.bagType?.name || '',
      ).trim();
      const bagSize = getBagWeightKg(item);

      const qty = Number(shipment.quantity || item.quantity || 0);
      const rate = Number(item.unitPrice || 0);
      const amount = parseFloat((qty * rate).toFixed(2));

      // Calculate package count if bags
      let packageText = '';
      const packingLines = ['PACKING:'];
      if (bagType) packingLines.push(bagType.toUpperCase());
      if (packing) {
        packingLines.push(
          packing.toUpperCase() === 'BULK'
            ? 'IN BULK'
            : `OF ${packing.toUpperCase()} EACH`,
        );
      }
      if (bagSize > 0 && qty > 0) {
        const bagCount = Math.round((qty * 1000) / bagSize);
        packageText = `${bagCount} BAGS\n${packingLines.join('\n')}`;
      } else {
        packageText =
          packing.toUpperCase() === 'BULK'
            ? 'IN BULK'
            : packingLines.join('\n');
      }

      const containerStr =
        containerNumbers.length > 0
          ? containerNumbers.join(', ')
          : shipment.noOfContainers
            ? `${shipment.noOfContainers} Container(s)`
            : '';

      const transportPart = isShipMovement
        ? [
            stuffingTransport.vessel
              ? `VESSEL: ${stuffingTransport.vessel}`
              : '',
            stuffingTransport.voyage
              ? `VOYAGE: ${stuffingTransport.voyage}`
              : '',
          ].filter(Boolean).join('\n')
        : resolvedTruckNumbers.length > 0
          ? `\n\nTRUCK NO:\n${resolvedTruckNumbers.join('\n')}`
          : '';
      const truckPart = transportPart ? `\n\n${transportPart}` : '';
      const marksAndNos = `${item.marking || 'BIG BAGS'}${truckPart}`;

      const truckPrefix =
        resolvedTruckNumbers.length > 0
          ? `${resolvedTruckNumbers.length} TRUCK CONTAIN\n`
          : '';
      const descriptionOfGoods = `${truckPrefix}${product.name || 'COMMODITY'}\n${item.quality ? item.quality + '\n' : ''}${item.origin ? item.origin + ' ORIGIN' : ''}`.trim();

      return {
        id: item.id || idx + 1,
        marksAndNos,
        containerNo: containerStr,
        noAndKindOfPackages: packageText,
        descriptionOfGoods,
        quantity: qty,
        quantityUnit: 'MT',
        rate: rate,
        amount: amount,
      };
    });

    if (goodsItems.length === 0) {
      const qty = Number(shipment.quantity || 0);
      goodsItems.push({
        id: 1,
        marksAndNos: 'AS PER CONTRACT',
        containerNo: containerNumbers.join(', ') || '—',
        noAndKindOfPackages: 'IN BULK',
        descriptionOfGoods: 'AGRICULTURAL COMMODITIES',
        quantity: qty,
        quantityUnit: 'MT',
        rate: 0,
        amount: 0,
      });
    }

    const currency = contract.currencyCode || 'USD';
    const totalQuantity = goodsItems.reduce((acc, it) => acc + Number(it.quantity || 0), 0);
    const totalAmount = goodsItems.reduce((acc, it) => acc + Number(it.amount || 0), 0);
    const amountInWords = convertAmountToWords(totalAmount, currency);

    // 5. Terms of Delivery & Payment (matching physical document layout with line breaks)
    const rawContract = contract as any;
    const paymentTermName =
      rawContract.paymentTerm?.name || '100% PAYMENT WITHIN 1 DAY AFTER DELIVERY';
    const incoterm =
      rawContract.incoterm ||
      rawContract.termsOfDelivery ||
      rawContract.deliveryTerm ||
      contract.shipmentType?.code ||
      contract.contractType ||
      '';
    const deliveryPlace =
      rawContract.deliveryPlace ||
      rawContract.destinationLocationName ||
      rawContract.portOfDischarge ||
      rawContract.destinationCountry ||
      '';
    const deliveryTermsStr = [incoterm, deliveryPlace].filter(Boolean).join(' ');
    const termsOfDeliveryPayment = [paymentTermName, deliveryTermsStr]
      .filter(Boolean)
      .join('\n');

    // 7. Preview next invoice number (shared numbering helper)
    const companyId = shipment.companyId || contract.companyId || (user?.companyId ?? null);
    const exportCommercialCode = this.resolveExportCommercialCode(contract);
    const nextNumberInfo = await this.previewNextNumber(
      companyId,
      exportCommercialCode,
    );

    // 8. Signature & stamp defaults
    const signatures = await this.signatureProvider.getSignaturesForCompany(companyId);

    // Current system date YYYY-MM-DD
    const today = new Date().toISOString().split('T')[0];

    const businessRef =
      shipment.businessTransaction?.businessReference ||
      contract.businessTransaction?.businessReference ||
      shipment.shipmentReference ||
      '';

    return {
      shipmentId: shipment.id,
      salesContractId: contract.id,
      purchaseContractId: purchaseContract?.id || null,
      companyId,
      invoiceNumber: nextNumberInfo.invoiceNumber,
      sequenceNumber: nextNumberInfo.sequenceNumber,
      isManualFirstSequence: nextNumberInfo.isManualFirstSequence,
      exportCommercialCode,
      invoiceDate: today,
      status: 'Draft',
      businessReference: businessRef,
      exporterRef: 'I.E.C. NO.0307027422',
      sellerOrderNo: contract.contractNumber,
      sellerOrderDate: contract.contractDate
        ? String(contract.contractDate).split('T')[0]
        : today,
      otherRef: '',
      buyerOrderNo: contract.enquiryId ? `ENQ-${contract.enquiryId.substring(0, 8)}` : '',
      buyerOrderDate: null,
      sellerDetails,
      consigneeDetails,
      notifyPartyDetails,
      buyerOtherThanConsignee: null,
      countryOfOrigin: this.resolveItemOrigins(contract),
      countryOfFinalDestination: contract.destinationCountry
        ? contract.destinationCountry.toUpperCase()
        : '',
      termsOfDeliveryPayment,
      carriageBy: stuffingTransport.carriageBy,
      placeOfLoading,
      placeOfUnloading:
        contract.destinationLocationName ||
        contract.portOfDischarge ||
        contract.deliveryPlace ||
        '',
      finalDestination:
        contract.destinationCountry ||
        contract.deliveryPlace ||
        '',
      truckNumbers: resolvedTruckNumbers,
      containerNumbers: resolvedContainerNumbers,
      goodsItems,
      currency,
      totalQuantity,
      totalAmount,
      amountChargeable: totalAmount,
      amountInWords,
      bankKey: contract.bankDetails?.key || null,
      bankDetails: contract.bankDetails || null,
      declaration: this.resolveItemOrigins(contract)
        ? `WE HEREBY CERTIFY THAT THE GOODS SUPPLIED ARE OF 100% ${this.resolveItemOrigins(contract)} ORIGIN.`
        : '',
      signatureUrl: signatures.signatureUrl || null,
      stampUrl: signatures.stampUrl || null,
      signatoryName: signatures.signatoryName || 'Authorized Signatory',
      signatoryDesignation: signatures.signatoryDesignation || 'Director',
      remarks: '',
      metadata: {
        businessReference: businessRef,
        shipmentMode: stuffingTransport.mode,
        vessel: stuffingTransport.vessel,
        voyage: stuffingTransport.voyage,
      },
    };
  }

  private hasValidInvoiceRecord(inv: any): boolean {
    return Boolean(inv?.id);
  }

  private parseIdList(
    rawInput: unknown,
    label: string,
    rejectDuplicates: boolean = false,
  ): number[] {
    const rawList = Array.isArray(rawInput)
      ? rawInput
      : typeof rawInput === 'string' && rawInput.trim() !== ''
        ? rawInput.split(',').map((s) => s.trim())
        : [];
    const parsed = rawList
      .filter((v) => v !== '' && v !== null && v !== undefined)
      .map((v) => Number(v));

    if (parsed.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
      throw new BadRequestException(`Invalid ${label} ID provided.`);
    }

    const unique = Array.from(new Set(parsed));
    if (rejectDuplicates && unique.length !== parsed.length) {
      throw new BadRequestException(
        `Duplicate ${label} IDs are not allowed.`,
      );
    }
    return unique;
  }

  private getShipmentBuyerKey(shipment: any): string {
    const contract = shipment?.salesContract;
    const buyerId = contract?.buyerId ?? contract?.buyer?.id ?? null;
    if (buyerId && Number(buyerId) > 0) {
      return `id:${Number(buyerId)}`;
    }
    const buyerName = String(contract?.buyer?.entityName || '')
      .trim()
      .toUpperCase();
    return buyerName ? `name:${buyerName}` : '';
  }

  private getShipmentProductKeys(shipment: any): string[] {
    const contract = shipment?.salesContract;
    const keys = new Set<string>();
    const items = Array.isArray(contract?.items) ? contract.items : [];
    for (const item of items) {
      const pId = item?.productId ?? item?.product?.id ?? null;
      if (pId && Number(pId) > 0) {
        keys.add(`id:${Number(pId)}`);
      } else {
        const pName = String(item?.product?.name || '')
          .trim()
          .toUpperCase();
        if (pName) keys.add(`name:${pName}`);
      }
    }
    return Array.from(keys);
  }

  private assertCombinedInvoiceEligibility(
    orderedShipments: SalesContractShipment[],
  ): void {
    const contractIds = new Set(
      orderedShipments.map((s) =>
        Number(s.salesContractId || (s as any).salesContract?.id || 0),
      ),
    );
    if (contractIds.has(0) || contractIds.size !== 1) {
      throw new BadRequestException(
        'Combined Export Invoice is allowed only for shipments belonging to the same Sales Contract.',
      );
    }

    const buyerKeys = new Set(
      orderedShipments.map((s) => this.getShipmentBuyerKey(s)),
    );
    if (buyerKeys.has('') || buyerKeys.size !== 1) {
      throw new BadRequestException(
        'Combined Export Invoice can only be generated for same Buyer and same Product.',
      );
    }

    const allProductKeys = new Set<string>();
    for (const s of orderedShipments) {
      const pKeys = this.getShipmentProductKeys(s);
      if (pKeys.length !== 1) {
        throw new BadRequestException(
          'Combined Export Invoice can only be generated for same Buyer and same Product.',
        );
      }
      allProductKeys.add(pKeys[0]);
    }
    if (allProductKeys.size !== 1) {
      throw new BadRequestException(
        'Combined Export Invoice can only be generated for same Buyer and same Product.',
      );
    }
  }

  private isStuffingCompleted(stuffing: any): boolean {
    if (!stuffing) return false;
    const stStatus = String(stuffing.stuffingStatus || '')
      .trim()
      .toLowerCase();
    const exStatus = String(stuffing.executionStatus || '')
      .trim()
      .toLowerCase();
    if (stStatus === 'cancelled' || exStatus === 'cancelled') return false;
    return (
      ['completed', 'stuffed'].includes(stStatus) ||
      ['executed', 'loading completed', 'completed', 'dispatched'].includes(
        exStatus,
      )
    );
  }

  private async findExistingInvoiceForStuffingGroup(
    stuffingGroupId?: number | null,
    transaction?: Transaction,
  ): Promise<ExportInvoice | null> {
    if (
      !stuffingGroupId ||
      !this.invoiceStuffingGroupModel ||
      typeof this.invoiceStuffingGroupModel.findAll !== 'function' ||
      typeof this.invoiceModel?.findByPk !== 'function'
    ) {
      return null;
    }

    const links = await this.invoiceStuffingGroupModel.findAll({
      where: { stuffingGroupId: Number(stuffingGroupId) },
      order: [['id', 'ASC']],
      ...(transaction ? { transaction } : {}),
    });
    for (const link of links || []) {
      const invId = Number((link as any)?.exportInvoiceId);
      if (!invId) continue;
      const existing = await this.invoiceModel.findByPk(
        invId,
        transaction ? { transaction } : undefined,
      );
      if (existing && this.hasValidInvoiceRecord(existing)) {
        return existing;
      }
    }
    return null;
  }

  private async findActiveInvoicesForTargets(params: {
    shipmentIds?: number[];
    stuffingIds?: number[];
    stuffingGroupIds?: number[];
    transaction?: Transaction;
  }): Promise<ExportInvoice[]> {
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
    const foundById = new Map<number, ExportInvoice>();

    const collectInvoice = (inv: any) => {
      if (this.hasValidInvoiceRecord(inv) && !foundById.has(Number(inv.id))) {
        foundById.set(Number(inv.id), inv);
      }
    };

    for (const gId of stuffingGroupIds) {
      const grpInv = await this.findExistingInvoiceForStuffingGroup(
        gId,
        params.transaction,
      );
      if (grpInv) collectInvoice(grpInv);
    }

    const seq = (this.invoiceModel as any)?.sequelize;
    if (seq && typeof seq.query === 'function') {
      if (shipmentIds.length > 0) {
        const [groupRows]: any = await seq.query(
          `SELECT ei.*
           FROM export_invoice_stuffing_groups eisg
           INNER JOIN export_invoices ei ON ei.id = eisg.export_invoice_id
           WHERE jsonb_typeof(eisg.shipment_ids) = 'array'
             AND EXISTS (
               SELECT 1
               FROM jsonb_array_elements_text(eisg.shipment_ids) AS elem(val)
               WHERE elem.val ~ '^[0-9]+$' AND elem.val::int IN (:shipmentIds)
             )
           ORDER BY ei.id ASC`,
          { replacements: { shipmentIds }, ...txOpt },
        );
        for (const r of Array.isArray(groupRows) ? groupRows : []) {
          collectInvoice({
            ...r,
            invoiceNumber: r.invoice_number ?? r.invoiceNumber,
            shipmentId: r.shipment_id ?? r.shipmentId,
          });
        }

        const [directRows]: any = await seq.query(
          `SELECT *
           FROM export_invoices
           WHERE shipment_id IN (:shipmentIds)
           ORDER BY id ASC`,
          { replacements: { shipmentIds }, ...txOpt },
        );
        for (const r of Array.isArray(directRows) ? directRows : []) {
          collectInvoice({
            ...r,
            invoiceNumber: r.invoice_number ?? r.invoiceNumber,
            shipmentId: r.shipment_id ?? r.shipmentId,
          });
        }
      }

      if (stuffingIds.length > 0) {
        const [stInvRows]: any = await seq.query(
          `SELECT *
           FROM export_invoices
           WHERE jsonb_typeof(metadata->'stuffingIds') = 'array'
             AND EXISTS (
               SELECT 1
               FROM jsonb_array_elements_text(metadata->'stuffingIds') AS elem(val)
               WHERE elem.val ~ '^[0-9]+$' AND elem.val::int IN (:stuffingIds)
             )
           ORDER BY id ASC`,
          { replacements: { stuffingIds }, ...txOpt },
        );
        for (const r of Array.isArray(stInvRows) ? stInvRows : []) {
          collectInvoice({
            ...r,
            invoiceNumber: r.invoice_number ?? r.invoiceNumber,
            shipmentId: r.shipment_id ?? r.shipmentId,
          });
        }
      }

      return Array.from(foundById.values());
    }

    // Fallback for unit tests with mocked Sequelize models (no seq.query)
    if (
      shipmentIds.length > 0 &&
      typeof this.invoiceModel?.findAll === 'function'
    ) {
      const directInvs = await this.invoiceModel.findAll({
        where: { shipmentId: { [Op.in]: shipmentIds } },
        ...txOpt,
      });
      for (const inv of directInvs || []) {
        collectInvoice(inv);
      }
    }

    if (
      (shipmentIds.length > 0 || stuffingIds.length > 0) &&
      this.invoiceStuffingGroupModel &&
      typeof this.invoiceStuffingGroupModel.findAll === 'function'
    ) {
      const allGroupLinks = await this.invoiceStuffingGroupModel.findAll(txOpt);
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
        const inv =
          (link as any).exportInvoice ||
          (typeof this.invoiceModel?.findByPk === 'function'
            ? await this.invoiceModel.findByPk(
                Number((link as any).exportInvoiceId),
                txOpt,
              )
            : null);
        if (inv) collectInvoice(inv);
      }
    }

    return Array.from(foundById.values());
  }

  /**
   * Initializes a combined Export Invoice from a StuffingExecutionGroup (multi-shipment).
   * Single-shipment initFromShipment remains completely untouched.
   */
  async initFromStuffingGroup(stuffingGroupId: number, user?: any) {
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
              include: [
                {
                  model: SalesContract,
                  as: 'salesContract',
                  include: [
                    { model: Partner, as: 'buyer' },
                    { model: Partner, as: 'seller' },
                    { model: Company, as: 'company' },
                    { model: PaymentTerm, as: 'paymentTerm' },
                    { model: ShipmentType, as: 'shipmentType' },
                    {
                      model: SalesContractItem,
                      as: 'items',
                      include: [
                        { model: Product, as: 'product' },
                        { model: BagType, as: 'bagType' },
                        { model: PackingType, as: 'packingType' },
                        {
                          model: BagSpecification,
                          as: 'bagSpecification',
                          include: [
                            { model: BagType, as: 'bagType' },
                            { model: PackingType, as: 'packingType' },
                          ],
                        },
                      ],
                    },
                  ],
                },
                { model: ShipmentStuffing, as: 'stuffingExecution' },
                { model: BusinessTransaction, as: 'businessTransaction' },
                { model: Company, as: 'company' },
              ],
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
      return this.initFromShipment(orderedShipments[0].id, user);
    }

    const existingInvoice = await this.findExistingInvoiceForStuffingGroup(
      Number(group.id || stuffingGroupId),
    );
    if (existingInvoice) {
      return {
        existingInvoiceId: existingInvoice.id,
        existingInvoiceNumber: existingInvoice.invoiceNumber,
        isMultiShipment: true,
        stuffingGroupId: Number(group.id || stuffingGroupId),
        stuffingGroupReference: group.groupReference || null,
      };
    }

    const stuffingByShipmentId = new Map<number, ShipmentStuffing>();
    for (const item of orderedItems as any[]) {
      const s = item.shipment;
      const st = item.shipmentStuffing || s?.stuffingExecution || null;
      if (s?.id && st) {
        stuffingByShipmentId.set(Number(s.id), st);
      }
    }

    return this.buildCombinedInitPayload(
      orderedShipments,
      stuffingByShipmentId,
      user,
      group,
    );
  }

  /**
   * Initializes a combined Export Invoice from multiple shipmentIds.
   * Delegates to single-shipment initFromShipment if only 1 shipmentId is provided.
   */
  async initFromMultiShipments(
    rawShipmentIds: string | number[],
    user?: any,
  ) {
    const rawList = Array.isArray(rawShipmentIds)
      ? rawShipmentIds
      : typeof rawShipmentIds === 'string'
        ? rawShipmentIds.split(',').map((s) => s.trim())
        : [];
    const shipmentIds = Array.from(
      new Set(
        rawList
          .map((v) => Number(v))
          .filter((id) => Number.isSafeInteger(id) && id > 0),
      ),
    );

    if (shipmentIds.length === 0) {
      throw new BadRequestException(
        'At least one valid shipmentId is required to initialize invoice.',
      );
    }

    if (shipmentIds.length === 1) {
      return this.initFromShipment(shipmentIds[0], user);
    }

    const shipments = await this.shipmentModel.findAll({
      where: { id: { [Op.in]: shipmentIds } },
      include: [
        {
          model: SalesContract,
          as: 'salesContract',
          include: [
            { model: Partner, as: 'buyer' },
            { model: Partner, as: 'seller' },
            { model: Company, as: 'company' },
            { model: PaymentTerm, as: 'paymentTerm' },
            { model: ShipmentType, as: 'shipmentType' },
            {
              model: SalesContractItem,
              as: 'items',
              include: [
                { model: Product, as: 'product' },
                { model: BagType, as: 'bagType' },
                { model: PackingType, as: 'packingType' },
                {
                  model: BagSpecification,
                  as: 'bagSpecification',
                  include: [
                    { model: BagType, as: 'bagType' },
                    { model: PackingType, as: 'packingType' },
                  ],
                },
              ],
            },
          ],
        },
        { model: ShipmentStuffing, as: 'stuffingExecution' },
        { model: BusinessTransaction, as: 'businessTransaction' },
        { model: Company, as: 'company' },
      ],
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

    if (matchedGroup?.id) {
      const existingInvoice = await this.findExistingInvoiceForStuffingGroup(
        matchedGroup.id,
      );
      if (existingInvoice) {
        return {
          existingInvoiceId: existingInvoice.id,
          existingInvoiceNumber: existingInvoice.invoiceNumber,
          isMultiShipment: true,
          stuffingGroupId: matchedGroup.id,
          stuffingGroupReference: matchedGroup.groupReference || null,
        };
      }
    } else {
      const activeInvoices = await this.findActiveInvoicesForTargets({
        shipmentIds,
      });
      if (activeInvoices.length > 0) {
        throw new BadRequestException(
          `Export Invoice (${activeInvoices[0].invoiceNumber}) has already been generated for one or more selected shipments.`,
        );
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

    return this.buildCombinedInitPayload(
      orderedShipments,
      stuffingByShipmentId,
      user,
      matchedGroup,
    );
  }

  private shipmentIncludeTree() {
    return [
      {
        model: SalesContract,
        as: 'salesContract',
        include: [
          { model: Partner, as: 'buyer' },
          { model: Partner, as: 'seller' },
          { model: Company, as: 'company' },
          { model: PaymentTerm, as: 'paymentTerm' },
          { model: ShipmentType, as: 'shipmentType' },
          {
            model: SalesContractItem,
            as: 'items',
            include: [
              { model: Product, as: 'product' },
              { model: BagType, as: 'bagType' },
              { model: PackingType, as: 'packingType' },
              {
                model: BagSpecification,
                as: 'bagSpecification',
                include: [
                  { model: BagType, as: 'bagType' },
                  { model: PackingType, as: 'packingType' },
                ],
              },
            ],
          },
        ],
      },
      { model: ShipmentStuffing, as: 'stuffingExecution' },
      { model: BusinessTransaction, as: 'businessTransaction' },
      { model: Company, as: 'company' },
    ];
  }

  /**
   * Initializes a combined Export Invoice from multiple ShipmentStuffing IDs
   * (`stuffingIds=12,14,17`). Single stuffingId delegates cleanly to initFromShipment.
   */
  async initFromMultiStuffings(
    rawStuffingIds: string | number[],
    user?: any,
  ) {
    const stuffingIds = this.parseIdList(rawStuffingIds, 'stuffing', false);
    if (stuffingIds.length === 0) {
      throw new BadRequestException(
        'At least one valid stuffingId is required to initialize invoice.',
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
      if (!this.isStuffingCompleted(st)) {
        throw new BadRequestException(
          `Stuffing execution #${st.id} must be completed before generating an Export Invoice.`,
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
      return this.initFromShipment(shipmentIds[0], user);
    }

    const shipments = await this.shipmentModel.findAll({
      where: { id: { [Op.in]: shipmentIds } },
      include: this.shipmentIncludeTree(),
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
          `Cancelled shipment (${s.shipmentReference || `#${s.id}`}) cannot be included in Export Invoice.`,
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

    const activeInvoices = await this.findActiveInvoicesForTargets({
      shipmentIds,
      stuffingIds,
      stuffingGroupIds: matchedGroup?.id ? [Number(matchedGroup.id)] : [],
    });
    if (activeInvoices.length === 1 && matchedGroup?.id) {
      return {
        existingInvoiceId: activeInvoices[0].id,
        existingInvoiceNumber: activeInvoices[0].invoiceNumber,
        isMultiShipment: true,
        stuffingIds,
        stuffingGroupId: matchedGroup.id,
        stuffingGroupReference: matchedGroup.groupReference || null,
      };
    }
    if (activeInvoices.length > 0) {
      throw new BadRequestException(
        `Export Invoice (${activeInvoices[0].invoiceNumber}) has already been generated for one or more selected stuffing executions.`,
      );
    }

    const stuffingByShipmentId = new Map<number, ShipmentStuffing>();
    for (const st of orderedStuffings) {
      stuffingByShipmentId.set(Number(st.shipmentId), st);
    }

    const payload = await this.buildCombinedInitPayload(
      orderedShipments,
      stuffingByShipmentId,
      user,
      matchedGroup,
    );
    return {
      ...payload,
      stuffingIds,
      ...(matchedGroup?.id ? { executionGroupIds: [Number(matchedGroup.id)] } : {}),
      metadata: {
        ...(payload.metadata || {}),
        stuffingIds,
        ...(matchedGroup?.id
          ? { executionGroupIds: [Number(matchedGroup.id)] }
          : {}),
      },
    };
  }

  /**
   * Initializes a combined Export Invoice from one or more StuffingExecutionGroup IDs
   * (`executionGroupIds=1,2`).
   */
  async initFromExecutionGroups(
    rawGroupIds: string | number[],
    user?: any,
  ) {
    const groupIds = this.parseIdList(rawGroupIds, 'executionGroup', false);
    if (groupIds.length === 0) {
      throw new BadRequestException(
        'At least one valid executionGroupId is required to initialize invoice.',
      );
    }

    if (groupIds.length === 1) {
      return this.initFromStuffingGroup(groupIds[0], user);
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
              include: this.shipmentIncludeTree(),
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
    const activeInvoices = await this.findActiveInvoicesForTargets({
      shipmentIds,
      stuffingIds,
      stuffingGroupIds: groupIds,
    });
    if (activeInvoices.length > 0) {
      throw new BadRequestException(
        `Export Invoice (${activeInvoices[0].invoiceNumber}) has already been generated for one or more selected stuffing execution groups.`,
      );
    }

    const payload = await this.buildCombinedInitPayload(
      orderedShipments,
      stuffingByShipmentId,
      user,
      null,
    );
    return {
      ...payload,
      stuffingIds,
      executionGroupIds: groupIds,
      metadata: {
        ...(payload.metadata || {}),
        stuffingIds,
        executionGroupIds: groupIds,
      },
    };
  }

  private async buildCombinedInitPayload(
    orderedShipments: SalesContractShipment[],
    stuffingByShipmentId: Map<number, ShipmentStuffing>,
    user?: any,
    stuffingGroup?: StuffingExecutionGroup | null,
  ) {
    const primaryShipment = orderedShipments[0];
    this.assertCombinedInvoiceEligibility(orderedShipments);

    const contract = primaryShipment.salesContract;
    if (!contract) {
      throw new BadRequestException(
        `Shipment #${primaryShipment.id} has no associated Sales Contract`,
      );
    }

    if (
      user?.companyId &&
      contract.companyId &&
      contract.companyId !== user.companyId
    ) {
      throw new NotFoundException(`Shipment #${primaryShipment.id} not found`);
    }

    const shipmentIds = orderedShipments.map((s) => Number(s.id));

    // 1. Trace Purchase Contract across selected shipments for Place of Loading
    let purchaseContract: any = null;
    let placeOfLoading = '';
    try {
      const pcShipmentLinks: any[] = await PurchaseContractShipment.findAll({
        where: { shipmentId: { [Op.in]: shipmentIds } },
      });
      const pcIds = Array.from(
        new Set(
          (pcShipmentLinks || [])
            .map((l) => Number(l?.purchaseContractId))
            .filter((id) => Number.isSafeInteger(id) && id > 0),
        ),
      );
      if (pcIds.length > 0) {
        const pcs = await this.purchaseContractModel.findAll({
          where: { id: { [Op.in]: pcIds } },
          order: [['updatedAt', 'DESC']],
        });
        purchaseContract =
          pcs.find((p) => Boolean(p?.placeOfLoading)) || pcs[0] || null;
      } else if (contract.id) {
        purchaseContract = await this.purchaseContractModel.findOne({
          where: { salesContractId: contract.id },
          order: [['updatedAt', 'DESC']],
        });
      }

      if (purchaseContract?.placeOfLoading) {
        placeOfLoading = purchaseContract.placeOfLoading;
      }
    } catch (e) {
      this.logger.warn(
        `Could not trace Purchase Contract for combined shipments [${shipmentIds.join(',')}]: ${e.message}`,
      );
    }

    if (!placeOfLoading) {
      placeOfLoading =
        contract.originLocationName ||
        contract.portOfLoading ||
        contract.originCountry ||
        '';
    }

    // 2. Collect unique trucks and containers across all Stuffing Execution records
    const truckSet = new Set<string>();
    const containerSet = new Set<string>();
    for (const s of orderedShipments) {
      const st = stuffingByShipmentId.get(Number(s.id));
      if (!st) continue;
      if (Array.isArray(st.trucks)) {
        st.trucks.forEach((t: any) => {
          if (t?.truckNo?.trim()) truckSet.add(t.truckNo.trim());
        });
      }
      if (Array.isArray(st.containers)) {
        st.containers.forEach((c: any) => {
          if (c?.containerNo?.trim()) containerSet.add(c.containerNo.trim());
        });
      }
    }
    const truckNumbers = Array.from(truckSet);
    const containerNumbers = Array.from(containerSet);
    const stuffingTransport = this.resolveStuffingTransport(
      Array.from(stuffingByShipmentId.values()),
      contract,
    );
    const isShipMovement =
      stuffingTransport.mode === 'SEA' ||
      stuffingTransport.mode === 'BULK' ||
      stuffingTransport.mode === 'OTHER';
    const resolvedTruckNumbers = isShipMovement ? [] : truckNumbers;

    // 3. Parties Mapping (from single Sales Contract)
    const sellerPartner = contract.seller;
    const company = primaryShipment.company || contract.company;
    const sellerDetails = {
      name:
        sellerPartner?.entityName ||
        company?.legalName ||
        company?.name ||
        'AGRICOM IMPEX',
      address:
        sellerPartner?.address ||
        (company?.name?.toUpperCase().includes('AGRICOM') ||
        company?.legalName?.toUpperCase().includes('AGRICOM')
          ? '202, 2ND FLOOR,\nAMALTAS APPT, RAJNAGAR,\nNAGPUR, MAHARASHTRA 440013\nMAHARASHTRA , INDIA'
          : company?.address
            ? [
                company?.address,
                company?.city,
                company?.state,
                company?.country,
                company?.pincode,
              ]
                .filter(Boolean)
                .join(', ')
            : '202, 2ND FLOOR,\nAMALTAS APPT, RAJNAGAR,\nNAGPUR, MAHARASHTRA 440013\nMAHARASHTRA , INDIA'),
      country:
        sellerPartner?.country ||
        company?.country ||
        contract.originCountry ||
        'INDIA',
      taxId:
        sellerPartner?.taxId ||
        company?.taxNumber ||
        'I.E.C. NO.0307027422',
      contactEmail: sellerPartner?.contactEmail || company?.email || '',
      phone: company?.phone || '',
    };

    const buyerPartner = contract.buyer;
    const consigneeDetails = {
      name: buyerPartner?.entityName || 'Consignee Name',
      address:
        buyerPartner?.address ||
        buyerPartner?.loadingAddress ||
        [buyerPartner?.city, buyerPartner?.country]
          .filter(Boolean)
          .join(', ') ||
        '',
      country: buyerPartner?.country || contract.destinationCountry || '',
      taxId: buyerPartner?.taxId || '',
      contactEmail: buyerPartner?.contactEmail || '',
      phone: buyerPartner?.contacts?.[0]?.phone || '',
    };

    const notifyPartyDetails = {
      ...consigneeDetails,
    };

    // 4. Goods Table: Aggregate rows with identical commercial attributes
    // Merge into ONE row when Product, Bag Type, Packing Type, Container Type,
    // Unit Price, and commercial values are identical; split only when they differ.
    const currency = contract.currencyCode || 'USD';
    const transportModeNorm = normalizeTransportMode(
      stuffingGroup?.transportCategory ||
        contract.originTransportMode ||
        contract.transportMode ||
        'sea',
    );
    const allShipmentRefs = orderedShipments.map(
      (s) => s.shipmentReference || `SHP-${s.id}`,
    );

    const buildPackagesText = (
      totalBags: number,
      bagTypeName: string,
      packingTypeName: string,
    ): string => {
      const packUpper = packingTypeName.trim().toUpperCase();
      if (totalBags <= 0 && packUpper === 'BULK') return 'IN BULK';
      const lines = totalBags > 0 ? [`${totalBags} BAGS`, 'PACKING:'] : ['PACKING:'];
      const bagUpper = bagTypeName.trim().toUpperCase();
      if (bagUpper) lines.push(bagUpper);
      if (packUpper) {
        lines.push(packUpper === 'BULK' ? 'IN BULK' : `OF ${packUpper} EACH`);
      }
      return lines.join('\n');
    };

    const buildDescriptionText = (
      unitCount: number,
      containerTypeLabel: string,
      productName: string,
      qtyMt: number,
    ): string => {
      const productUpper = (productName || 'COMMODITY').trim().toUpperCase();
      const containerUpper = (containerTypeLabel || '20 FT')
        .trim()
        .toUpperCase();
      if (transportModeNorm === 'BULK') {
        return `${qtyMt} MT IN BULK\nOF\n${productUpper}`;
      }
      if (transportModeNorm === 'ROAD') {
        return `${unitCount} ${unitCount === 1 ? 'TRUCK' : 'TRUCKS'}\nOF\n${productUpper}`;
      }
      if (transportModeNorm === 'RAIL') {
        return `${unitCount} ${unitCount === 1 ? 'WAGON' : 'WAGONS'}\nOF\n${productUpper}`;
      }
      if (transportModeNorm === 'AIR') {
        return `${unitCount} ${unitCount === 1 ? 'AIR SHIPMENT' : 'AIR SHIPMENTS'}\nOF\n${productUpper}`;
      }
      return `${unitCount} × ${containerUpper} ${unitCount === 1 ? 'CONTAINER' : 'CONTAINERS'}\nOF\n${productUpper}`;
    };

    const formatMarksForShipments = (markingText: string): string => {
      const clean = String(markingText || '').trim();
      return clean ? clean.toUpperCase() : '';
    };

    interface AggregatedContractItemGroup {
      key: string;
      productName: string;
      bagTypeName: string;
      packingTypeName: string;
      containerTypeLabel: string;
      unitPrice: number;
      bagSize: number;
      markingText: string;
      contractItemQty: number;
    }

    const contractItems = contract.items || [];
    const printOverrides = (contract as any).printOverrides || {};
    const mergedItemGroupMap = new Map<string, AggregatedContractItemGroup>();
    for (let itemIdx = 0; itemIdx < contractItems.length; itemIdx++) {
      const it: any = contractItems[itemIdx];
      const productName = String(it?.product?.name || 'COMMODITY').trim();
      const productKey = String(it?.productId || productName)
        .trim()
        .toUpperCase();
      const bagTypeName = String(
        it?.bagType?.name || it?.bagSpecification?.bagType?.name || '',
      ).trim();
      const bagTypeKey = String(it?.bagTypeId || bagTypeName)
        .trim()
        .toUpperCase();
      const packingTypeName = String(
        it?.packingType?.name || it?.bagSpecification?.packingType?.name || '',
      ).trim();
      const packingTypeKey = String(it?.packingTypeId || packingTypeName)
        .trim()
        .toUpperCase();
      const containerTypeLabel = String(
        it?.containerType || contract.containerType || '20 FT',
      )
        .trim()
        .toUpperCase();
      const containerKey =
        transportModeNorm === 'SEA' || transportModeNorm === 'OTHER'
          ? containerTypeLabel
          : transportModeNorm;
      const unitPrice = Number(it?.unitPrice || 0);
      const qualityKey = String(it?.quality || '')
        .trim()
        .toUpperCase();
      const originKey = String(it?.origin || '')
        .trim()
        .toUpperCase();
      const overrideMarking =
        printOverrides[`marking_${itemIdx}`] ??
        (itemIdx === 0 ? printOverrides.marking_0 : '');
      const markingText = String(it?.marking || overrideMarking || '').trim();
      const bagSize = getBagWeightKg(it);

      const sig = [
        contract.id,
        productKey,
        bagTypeKey,
        packingTypeKey,
        containerKey,
        unitPrice.toFixed(4),
        currency,
        qualityKey,
        originKey,
        markingText.toUpperCase(),
      ].join('||');

      const existingGroup = mergedItemGroupMap.get(sig);
      if (existingGroup) {
        existingGroup.contractItemQty += Number(it?.quantity || 0);
      } else {
        mergedItemGroupMap.set(sig, {
          key: sig,
          productName,
          bagTypeName,
          packingTypeName,
          containerTypeLabel,
          unitPrice,
          bagSize,
          markingText,
          contractItemQty: Number(it?.quantity || 0),
        });
      }
    }

    const mergedItemGroups = Array.from(mergedItemGroupMap.values());
    let goodsItems: any[] = [];

    if (mergedItemGroups.length <= 1) {
      const baseGroup: AggregatedContractItemGroup = mergedItemGroups[0] || {
        key: 'default',
        productName: 'COMMODITY',
        bagTypeName: '',
        packingTypeName: '',
        containerTypeLabel: String(contract.containerType || '20 FT')
          .trim()
          .toUpperCase(),
        unitPrice: Number(primaryShipment.ratePerMt || 0),
        bagSize: 0,
        markingText: '',
        contractItemQty: 0,
      };

      const bucketsByRate = new Map<string, SalesContractShipment[]>();
      for (const sh of orderedShipments) {
        const effectiveRate =
          sh.ratePerMt != null && Number(sh.ratePerMt) > 0
            ? Number(sh.ratePerMt)
            : baseGroup.unitPrice;
        const rateKey = effectiveRate.toFixed(4);
        if (!bucketsByRate.has(rateKey)) {
          bucketsByRate.set(rateKey, []);
        }
        bucketsByRate.get(rateKey)!.push(sh);
      }

      const rateBuckets = Array.from(bucketsByRate.entries());
      goodsItems = rateBuckets.map(([rateKey, bucketShipments], bucketIdx) => {
        const rate = Number(rateKey);
        const qty = parseFloat(
          bucketShipments
            .reduce((sum, s) => sum + Number(s.quantity || 0), 0)
            .toFixed(3),
        );
        const totalBags =
          baseGroup.bagSize > 0 && qty > 0
            ? Math.round((qty * 1000) / baseGroup.bagSize)
            : 0;
        const containerCount = bucketShipments.reduce(
          (sum, s) =>
            sum + (Number(s.noOfContainers) > 0 ? Number(s.noOfContainers) : 1),
          0,
        );
        const refsInBucket = bucketShipments.map(
          (s) => s.shipmentReference || `SHP-${s.id}`,
        );
        const amount = parseFloat((qty * rate).toFixed(2));

        return {
          id: `group-${stuffingGroup?.id || primaryShipment.id}-${bucketIdx + 1}`,
          shipmentId: bucketShipments[0]?.id || primaryShipment.id,
          shipmentReference: refsInBucket.join(', '),
          shipmentReferences: refsInBucket,
          marksAndNos: formatMarksForShipments(baseGroup.markingText),
          containerNo: '',
          noAndKindOfPackages: buildPackagesText(
            totalBags,
            baseGroup.bagTypeName,
            baseGroup.packingTypeName,
          ),
          descriptionOfGoods: buildDescriptionText(
            containerCount,
            baseGroup.containerTypeLabel,
            baseGroup.productName,
            qty,
          ),
          quantity: qty,
          quantityUnit: 'MT',
          rate,
          amount,
        };
      });
    } else {
      const totalSelectedQty = orderedShipments.reduce(
        (sum, s) => sum + Number(s.quantity || 0),
        0,
      );
      const totalContractItemQty = mergedItemGroups.reduce(
        (sum, g) => sum + Number(g.contractItemQty || 0),
        0,
      );
      const totalShipmentContainers = orderedShipments.reduce(
        (sum, s) =>
          sum + (Number(s.noOfContainers) > 0 ? Number(s.noOfContainers) : 1),
        0,
      );

      let remainingQty = parseFloat(totalSelectedQty.toFixed(3));
      goodsItems = mergedItemGroups.map((grp, grpIdx) => {
        const share =
          totalContractItemQty > 0
            ? grp.contractItemQty / totalContractItemQty
            : 1 / mergedItemGroups.length;
        const qty =
          grpIdx === mergedItemGroups.length - 1
            ? Math.max(0, parseFloat(remainingQty.toFixed(3)))
            : parseFloat((totalSelectedQty * share).toFixed(3));
        remainingQty = parseFloat((remainingQty - qty).toFixed(3));

        const totalBags =
          grp.bagSize > 0 && qty > 0
            ? Math.round((qty * 1000) / grp.bagSize)
            : 0;
        const unitCount = Math.max(
          1,
          Math.round(totalShipmentContainers * share),
        );
        const amount = parseFloat((qty * grp.unitPrice).toFixed(2));

        return {
          id: `group-${stuffingGroup?.id || primaryShipment.id}-${grpIdx + 1}`,
          shipmentId: primaryShipment.id,
          shipmentReference: allShipmentRefs.join(', '),
          shipmentReferences: allShipmentRefs,
          marksAndNos: formatMarksForShipments(grp.markingText),
          containerNo: '',
          noAndKindOfPackages: buildPackagesText(
            totalBags,
            grp.bagTypeName,
            grp.packingTypeName,
          ),
          descriptionOfGoods: buildDescriptionText(
            unitCount,
            grp.containerTypeLabel,
            grp.productName,
            qty,
          ),
          quantity: qty,
          quantityUnit: 'MT',
          rate: grp.unitPrice,
          amount,
        };
      });
    }

    const totalQuantity = goodsItems.reduce(
      (acc, it) => acc + Number(it.quantity || 0),
      0,
    );
    const totalAmount = goodsItems.reduce(
      (acc, it) => acc + Number(it.amount || 0),
      0,
    );
    const amountInWords = convertAmountToWords(totalAmount, currency);

    // 5. Terms of Delivery & Payment
    const rawContract = contract as any;
    const paymentTermName =
      rawContract.paymentTerm?.name ||
      '100% PAYMENT WITHIN 1 DAY AFTER DELIVERY';
    const incoterm =
      rawContract.incoterm ||
      rawContract.termsOfDelivery ||
      rawContract.deliveryTerm ||
      contract.shipmentType?.code ||
      contract.contractType ||
      '';
    const deliveryPlace =
      rawContract.deliveryPlace ||
      rawContract.destinationLocationName ||
      rawContract.portOfDischarge ||
      rawContract.destinationCountry ||
      '';
    const deliveryTermsStr = [incoterm, deliveryPlace]
      .filter(Boolean)
      .join(' ');
    const termsOfDeliveryPayment = [paymentTermName, deliveryTermsStr]
      .filter(Boolean)
      .join('\n');

    const modeStr = String(
      stuffingGroup?.transportCategory ||
        contract.originTransportMode ||
        contract.transportMode ||
        '',
    )
      .trim()
      .toUpperCase();
    const carriageBy =
      modeStr.includes('RAIL') || modeStr.includes('WAGON')
        ? 'RAIL'
        : modeStr.includes('AIR')
          ? 'AIR'
          : modeStr.includes('SEA') ||
              modeStr.includes('OCEAN') ||
              modeStr.includes('CONTAINER')
            ? 'SHIP'
            : 'ROAD';

    // 6. Invoice Number & Signatures
    const companyId =
      primaryShipment.companyId ||
      contract.companyId ||
      (user?.companyId ?? null);
    const exportCommercialCode = this.resolveExportCommercialCode(contract);
    const nextNumberInfo = await this.previewNextNumber(
      companyId,
      exportCommercialCode,
    );
    const signatures =
      await this.signatureProvider.getSignaturesForCompany(companyId);
    const today = new Date().toISOString().split('T')[0];

    const shipmentReferences = orderedShipments.map(
      (s) => s.shipmentReference || `SHP-${s.id}`,
    );
    const businessRefs = Array.from(
      new Set(
        orderedShipments
          .map(
            (s) =>
              s.businessTransaction?.businessReference ||
              contract.businessTransaction?.businessReference,
          )
          .filter(Boolean),
      ),
    );
    const businessRef =
      businessRefs.length > 0
        ? businessRefs.join(', ')
        : shipmentReferences[0] || '';

    return {
      isMultiShipment: true,
      stuffingGroupId: stuffingGroup?.id || null,
      stuffingGroupReference: stuffingGroup?.groupReference || null,
      shipmentIds,
      shipmentReferences,
      shipmentId: primaryShipment.id,
      salesContractId: contract.id,
      purchaseContractId: purchaseContract?.id || null,
      companyId,
      invoiceNumber: nextNumberInfo.invoiceNumber,
      sequenceNumber: nextNumberInfo.sequenceNumber,
      isManualFirstSequence: nextNumberInfo.isManualFirstSequence,
      exportCommercialCode,
      invoiceDate: today,
      status: 'Draft',
      businessReference: businessRef,
      exporterRef: 'I.E.C. NO.0307027422',
      sellerOrderNo: contract.contractNumber,
      sellerOrderDate: contract.contractDate
        ? String(contract.contractDate).split('T')[0]
        : today,
      otherRef: '',
      buyerOrderNo: contract.enquiryId
        ? `ENQ-${contract.enquiryId.substring(0, 8)}`
        : '',
      buyerOrderDate: null,
      sellerDetails,
      consigneeDetails,
      notifyPartyDetails,
      buyerOtherThanConsignee: null,
      countryOfOrigin: this.resolveItemOrigins(contract),
      countryOfFinalDestination: contract.destinationCountry
        ? contract.destinationCountry.toUpperCase()
        : '',
      termsOfDeliveryPayment,
      carriageBy,
      placeOfLoading,
      placeOfUnloading:
        contract.destinationLocationName ||
        contract.portOfDischarge ||
        contract.deliveryPlace ||
        '',
      finalDestination:
        contract.destinationCountry || contract.deliveryPlace || '',
      truckNumbers: resolvedTruckNumbers,
      containerNumbers,
      goodsItems,
      currency,
      totalQuantity,
      totalAmount,
      amountChargeable: totalAmount,
      amountInWords,
      bankKey: contract.bankDetails?.key || null,
      bankDetails: contract.bankDetails || null,
      declaration: this.resolveItemOrigins(contract)
        ? `WE HEREBY CERTIFY THAT THE GOODS SUPPLIED ARE OF 100% ${this.resolveItemOrigins(contract)} ORIGIN.`
        : '',
      signatureUrl: signatures.signatureUrl || null,
      stampUrl: signatures.stampUrl || null,
      signatoryName: signatures.signatoryName || 'Authorized Signatory',
      signatoryDesignation: signatures.signatoryDesignation || 'Director',
      remarks: '',
      metadata: {
        businessReference: businessRef,
        isMultiShipment: true,
        shipmentMode: stuffingTransport.mode,
        vessel: stuffingTransport.vessel,
        voyage: stuffingTransport.voyage,
        stuffingGroupId: stuffingGroup?.id || null,
        stuffingGroupReference: stuffingGroup?.groupReference || null,
        shipmentIds,
        shipmentReferences,
      },
    };
  }

  /**
   * Creates and stores a new Export Invoice in the database
   */
  async create(dto: CreateExportInvoiceDto, user?: any) {
    const companyId = dto.companyId || (user?.companyId ?? null);

    // Auto calculate totals if not provided or to ensure arithmetic accuracy
    let totalQty = 0;
    let totalAmt = 0;

    const goods = (dto.goodsItems || []).map((item) => {
      const q = Number(item.quantity || 0);
      const r = Number(item.rate || 0);
      const a = parseFloat((q * r).toFixed(2));
      totalQty += q;
      totalAmt += a;
      return {
        ...item,
        quantity: q,
        rate: r,
        amount: a,
      };
    });

    const currency = (dto.currency || 'USD').toUpperCase();
    const finalTotalAmount = dto.totalAmount !== undefined ? Number(dto.totalAmount) : totalAmt;
    const finalTotalQty = dto.totalQuantity !== undefined ? Number(dto.totalQuantity) : totalQty;
    const amountChargeable = dto.amountChargeable !== undefined ? Number(dto.amountChargeable) : finalTotalAmount;
    const words = dto.amountInWords || convertAmountToWords(amountChargeable, currency);

    let bankDetails = dto.bankDetails;
    let bankKey = dto.bankDetails?.key || dto.bankKey || null;

    // Contract number & independent commercial code resolution for invoice numbering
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
        if (!resolvedCountryOfOrigin) {
          resolvedCountryOfOrigin = this.resolveItemOrigins(sc);
        }
      }
    }

    const requestedStuffingIds = this.parseIdList(
      dto.stuffingIds,
      'stuffing',
      true,
    );
    const requestedExecutionGroupIds = this.parseIdList(
      dto.executionGroupIds,
      'executionGroup',
      true,
    );
    const requestedShipmentIds = this.parseIdList(
      dto.shipmentIds,
      'shipment',
      true,
    );

    const seqInstance = (this.invoiceModel as any)?.sequelize;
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
      const isGroupedInvoice = Boolean(
        dto.stuffingGroupId ||
          resolvedGroupShipmentIds.length > 1 ||
          resolvedStuffingIds.length > 1 ||
          requestedExecutionGroupIds.length > 1,
      );

      // Acquire parent row-level FOR UPDATE locks BEFORE checking active invoices
      // so concurrent requests for the same stuffing/shipment serialize cleanly.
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
          if (!this.isStuffingCompleted(st)) {
            throw new BadRequestException(
              `Stuffing execution #${st.id} must be completed before generating an Export Invoice.`,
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

      if (dto.stuffingGroupId) {
        const existingGroupInvoice =
          await this.findExistingInvoiceForStuffingGroup(
            dto.stuffingGroupId,
            transaction,
          );
        if (existingGroupInvoice) {
          throw new BadRequestException(
            `A combined Export Invoice (${existingGroupInvoice.invoiceNumber}) already exists for Stuffing Execution Group #${dto.stuffingGroupId}.`,
          );
        }
      }

      if (
        targetShipmentIdsForLock.length > 0 ||
        resolvedStuffingIds.length > 0 ||
        stuffingGroupIdsToCheck.length > 0
      ) {
        const activeInvoices = await this.findActiveInvoicesForTargets({
          shipmentIds: targetShipmentIdsForLock,
          stuffingIds: resolvedStuffingIds,
          stuffingGroupIds: stuffingGroupIdsToCheck,
          transaction,
        });
        if (activeInvoices.length > 0) {
          throw new BadRequestException(
            `This stuffing execution has already been linked to Export Invoice ${activeInvoices[0].invoiceNumber}.`,
          );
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

      if (isGroupedInvoice) {
        const shipmentIdsForValidation = Array.from(
          new Set(resolvedGroupShipmentIds),
        ).sort((a, b) => a - b);
        if (
          shipmentIdsForValidation.length > 0 &&
          typeof this.shipmentModel?.findAll === 'function'
        ) {
          const loadedShipments = await this.shipmentModel.findAll({
            where: { id: { [Op.in]: shipmentIdsForValidation } },
            include: this.shipmentIncludeTree(),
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
                    `Cancelled shipment (${(s as any).shipmentReference || `#${s.id}`}) cannot be included in Export Invoice.`,
                  );
                }
              }
              this.assertCombinedInvoiceEligibility(loadedShipments);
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
                  'Combined Export Invoice is allowed only for shipments belonging to the same Sales Contract.',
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
                          s.salesContract?.businessTransaction?.businessReference,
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
            'Export Invoice Sales Contract must match the linked shipment.',
          );
        }
        resolvedSalesContractId = shipmentContractId || null;
      }

      // Allocate invoice number & sequence AFTER lock and duplicate/eligibility checks pass
      const resolvedInvoiceCode = this.resolveExportCommercialCode(
        {
          exportCommercialCode: contractExportCommercialCode,
          contractNumber: resolvedContractNumber,
        },
        resolvedContractNumber,
      );
      let invoiceNumber = dto.invoiceNumber;
      let sequenceNumber = dto.sequenceNumber || 0;

      if (!invoiceNumber) {
        const consumed = await this.invoiceNumberService.consumeNextNumber(
          companyId,
          resolvedInvoiceCode,
          dto.sequenceNumber,
          transaction,
        );
        invoiceNumber = consumed.invoiceNumber;
        sequenceNumber = consumed.sequenceNumber;
      } else if (dto.sequenceNumber) {
        await this.invoiceNumberService.consumeNextNumber(
          companyId,
          resolvedInvoiceCode,
          dto.sequenceNumber,
          transaction,
        );
      }

      if (resolvedSalesContractId) {
        const linkedContract = await this.contractModel.findByPk(
          resolvedSalesContractId,
          txFindOpts,
        );
        if (dto.bankDetails === undefined) {
          bankDetails = linkedContract?.bankDetails || null;
          bankKey = bankDetails?.key || null;
        }
      }
      if (bankDetails) {
        const formatted =
          bankDetails.formattedText ||
          bankDetails.bankDetailsText ||
          bankDetails.additionalDetails ||
          '';
        bankDetails = {
          ...bankDetails,
          formattedText: formatted,
          bankDetailsText: formatted,
          additionalDetails: formatted,
        };
        bankKey = bankDetails.key || bankKey;
      }

      const created = await this.invoiceModel.create(
        {
          companyId,
          salesContractId: resolvedSalesContractId || null,
          shipmentId: effectivePrimaryShipmentId,
          purchaseContractId: dto.purchaseContractId || null,
          invoiceNumber,
          sequenceNumber,
          invoiceDate: dto.invoiceDate || new Date().toISOString().split('T')[0],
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
          totalAmount: finalTotalAmount,
          amountChargeable,
          amountInWords: words,
          bankKey,
          bankDetails: bankDetails || null,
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
          metadata: {
            ...(dto.metadata || {}),
            ...(businessRef ? { businessReference: businessRef } : {}),
            ...(dto.placeOfReceiptByPreCarrier
              ? { placeOfReceiptByPreCarrier: dto.placeOfReceiptByPreCarrier }
              : {}),
            ...(isGroupedInvoice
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
          },
          createdBy: user?.id || null,
          updatedBy: user?.id || null,
        },
        txFindOpts,
      );

      if (
        isGroupedInvoice &&
        this.invoiceStuffingGroupModel &&
        typeof this.invoiceStuffingGroupModel.create === 'function'
      ) {
        const groupLinkPayload = {
          exportInvoiceId: created.id,
          stuffingGroupId: dto.stuffingGroupId || null,
          shipmentIds: resolvedGroupShipmentIds,
        };
        if (transaction) {
          await this.invoiceStuffingGroupModel.create(
            groupLinkPayload,
            txFindOpts,
          );
        } else {
          await this.invoiceStuffingGroupModel.create(groupLinkPayload);
        }
      }

      return created;
    });
  }

  /**
   * Retrieves list of Export Invoices with search and filters
   */
  async findAll(query: QueryExportInvoiceDto, user?: any) {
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

    const seqForSearch = (this.invoiceModel as any)?.sequelize;
    const findMappedInvoiceIdsByShipmentIds = async (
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
            `SELECT export_invoice_id AS id
             FROM export_invoice_stuffing_groups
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
             FROM export_invoices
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
            `Could not query mapped invoice IDs by shipmentIds: ${err.message}`,
          );
        }
      }
      return Array.from(found);
    };

    const andConditions: any[] = [];

    if (query.shipmentId) {
      const targetSid = Number(query.shipmentId);
      const mappedInvIds = await findMappedInvoiceIdsByShipmentIds([targetSid]);
      andConditions.push({
        [Op.or]: [
          { shipmentId: query.shipmentId },
          ...(mappedInvIds.length > 0 ? [{ id: { [Op.in]: mappedInvIds } }] : []),
        ],
      });
    }

    if (query.status && query.status !== 'all') {
      where.status = query.status;
    }

    if (query.currency) {
      where.currency = query.currency.toUpperCase();
    }

    if (query.invoiceDateFrom || query.invoiceDateTo) {
      where.invoiceDate = {};
      if (query.invoiceDateFrom) {
        where.invoiceDate[Op.gte] = query.invoiceDateFrom;
      }
      if (query.invoiceDateTo) {
        where.invoiceDate[Op.lte] = query.invoiceDateTo;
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
        const mappedInvIds = await findMappedInvoiceIdsByShipmentIds(sIds);
        andConditions.push({
          [Op.or]: [
            ...(cIds.length > 0 ? [{ salesContractId: { [Op.in]: cIds } }] : []),
            ...(sIds.length > 0 ? [{ shipmentId: { [Op.in]: sIds } }] : []),
            ...(mappedInvIds.length > 0 ? [{ id: { [Op.in]: mappedInvIds } }] : []),
            { 'metadata.businessReference': query.businessReference.trim().toUpperCase() },
          ],
        });
      }
    }

    if (query.search) {
      const s = `%${query.search.trim()}%`;
      const orConditions: any[] = [
        { invoiceNumber: { [Op.iLike]: s } },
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
          const mappedInvIds = await findMappedInvoiceIdsByShipmentIds(sIds);
          if (cIds.length > 0) {
            orConditions.push({ salesContractId: { [Op.in]: cIds } });
          }
          if (sIds.length > 0) {
            orConditions.push({ shipmentId: { [Op.in]: sIds } });
          }
          if (mappedInvIds.length > 0) {
            orConditions.push({ id: { [Op.in]: mappedInvIds } });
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
        attributes: ['id', 'contractNumber', 'contractDate', 'businessTransactionId'],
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
        attributes: ['id', 'shipmentReference', 'quantity', 'shipmentDate', 'businessTransactionId'],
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
    if (this.invoiceStuffingGroupModel) {
      findAllIncludes.push({
        model: ExportInvoiceStuffingGroup,
        as: 'stuffingGroupLink',
        required: false,
      });
    }

    const { rows, count } = await this.invoiceModel.findAndCountAll({
      where,
      limit,
      offset,
      order: [[sortBy, sortOrder]],
      include: findAllIncludes,
    });

    // Lookup fallback contracts by sellerOrderNo for invoices without direct contract/shipment link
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
        this.logger.warn(`Could not lookup contracts by sellerOrderNo: ${e.message}`);
      }
    }

    const data = rows.map((inv) => {
      const plain = inv.get({ plain: true });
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
      const groupShipmentIds = Array.isArray(plain.stuffingGroupLink?.shipmentIds)
        ? plain.stuffingGroupLink.shipmentIds.map(Number).filter((id: number) => id > 0)
        : Array.isArray(plain.metadata?.shipmentIds)
          ? plain.metadata.shipmentIds.map(Number).filter((id: number) => id > 0)
          : [];
      const stuffingIds = Array.isArray(plain.metadata?.stuffingIds)
        ? plain.metadata.stuffingIds.map(Number).filter((id: number) => id > 0)
        : [];
      const executionGroupIds = Array.isArray(plain.metadata?.executionGroupIds)
        ? plain.metadata.executionGroupIds
            .map(Number)
            .filter((id: number) => id > 0)
        : [];
      const shipmentReferences = Array.isArray(plain.metadata?.shipmentReferences)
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
   * Retrieves a single Export Invoice by ID, hydrating all mapped shipments
   * and stuffing executions from ExportInvoiceStuffingGroup rather than only shipment_id.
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
    if (this.invoiceStuffingGroupModel) {
      findOneIncludes.push({
        model: ExportInvoiceStuffingGroup,
        as: 'stuffingGroupLink',
        required: false,
      });
    }

    const invoice = await this.invoiceModel.findByPk(id, {
      include: findOneIncludes,
    });

    if (!invoice) {
      throw new NotFoundException(`Export Invoice #${id} not found`);
    }

    const plain = invoice.get({ plain: true });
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
        this.logger.warn(`Could not lookup contract for sellerOrderNo: ${e.message}`);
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
          `Could not resolve group shipments in findOne for invoice #${id}: ${e.message}`,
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
          `Could not resolve stuffings in findOne for invoice #${id}: ${e.message}`,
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
                      plain.salesContract?.businessTransaction?.businessReference,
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
          `Could not hydrate mapped shipments for invoice #${id}: ${e.message}`,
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

    (invoice as any).setDataValue('businessReference', businessRef);
    (invoice as any).businessReference = businessRef;

    const resolvedCodeForFindOne =
      plain.salesContract?.exportCommercialCode ||
      fallbackContract?.exportCommercialCode ||
      null;
    if (resolvedCodeForFindOne) {
      (invoice as any).setDataValue(
        'exportCommercialCode',
        resolvedCodeForFindOne,
      );
      (invoice as any).exportCommercialCode = resolvedCodeForFindOne;
    }

    if (isMulti) {
      (invoice as any).setDataValue('isMultiShipment', true);
      (invoice as any).isMultiShipment = true;
      (invoice as any).setDataValue('stuffingGroupId', grpId);
      (invoice as any).stuffingGroupId = grpId;
      (invoice as any).setDataValue('executionGroupIds', executionGroupIds);
      (invoice as any).executionGroupIds = executionGroupIds;
      (invoice as any).setDataValue('stuffingIds', grpStuffingIds);
      (invoice as any).stuffingIds = grpStuffingIds;
      (invoice as any).setDataValue('shipmentIds', grpShipmentIds);
      (invoice as any).shipmentIds = grpShipmentIds;
      (invoice as any).setDataValue(
        'shipmentReferences',
        mappedShipmentReferences,
      );
      (invoice as any).shipmentReferences = mappedShipmentReferences;
      if (mappedShipments.length > 0) {
        (invoice as any).setDataValue('shipments', mappedShipments);
        (invoice as any).shipments = mappedShipments;
      }
    }

    return invoice;
  }

  /**
   * Updates an existing Export Invoice while preserving stuffing-group mappings
   */
  async update(id: number, dto: UpdateExportInvoiceDto, user?: any) {
    const invoice = await this.findOne(id, user);
    if (
      dto.salesContractId !== undefined &&
      Number(dto.salesContractId || 0) !== Number(invoice.salesContractId || 0)
    ) {
      throw new BadRequestException(
        'An Export Invoice cannot be reassigned to a different Sales Contract.',
      );
    }

    // Recalculate totals if goodsItems updated
    if (dto.goodsItems) {
      let totalQty = 0;
      let totalAmt = 0;
      const goods = dto.goodsItems.map((item) => {
        const q = Number(item.quantity || 0);
        const r = Number(item.rate || 0);
        const a = parseFloat((q * r).toFixed(2));
        totalQty += q;
        totalAmt += a;
        return {
          ...item,
          quantity: q,
          rate: r,
          amount: a,
        };
      });
      dto.goodsItems = goods;
      dto.totalQuantity = dto.totalQuantity !== undefined ? dto.totalQuantity : totalQty;
      dto.totalAmount = dto.totalAmount !== undefined ? dto.totalAmount : totalAmt;
      dto.amountChargeable = dto.amountChargeable !== undefined ? dto.amountChargeable : dto.totalAmount;
      const curr = dto.currency || invoice.currency;
      dto.amountInWords = dto.amountInWords || convertAmountToWords(dto.amountChargeable, curr);
    }

    if (invoice.salesContractId && dto.bankDetails === undefined && !invoice.bankDetails) {
      const linkedContract = await this.contractModel.findByPk(
        invoice.salesContractId,
      );
      dto.bankDetails = linkedContract?.bankDetails || null;
      dto.bankKey = linkedContract?.bankDetails?.key || null;
    }

    // Bank resolution for legacy invoices that are not linked to a Sales Contract.
    if (!invoice.salesContractId && dto.bankKey && !dto.bankDetails) {
      const bankOpt = await this.bankProvider.getBankByKey(dto.bankKey);
      if (bankOpt) dto.bankDetails = bankOpt.details;
    }
    if (dto.bankDetails && dto.bankDetails.key) {
      dto.bankKey = dto.bankDetails.key;
    }
    if (dto.bankDetails) {
      const formatted = dto.bankDetails.formattedText || dto.bankDetails.bankDetailsText || dto.bankDetails.additionalDetails || '';
      dto.bankDetails = {
        ...dto.bankDetails,
        formattedText: formatted,
        bankDetailsText: formatted,
        additionalDetails: formatted,
      };
    }

    const existingMeta = invoice.metadata || {};
    const invAny = invoice as any;
    const isGrouped = Boolean(
      invAny.isMultiShipment ||
        invoice.stuffingGroupLink ||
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
            ...(invAny.stuffingGroupId || existingMeta.stuffingGroupId
              ? {
                  stuffingGroupId:
                    invAny.stuffingGroupId || existingMeta.stuffingGroupId,
                }
              : {}),
            ...(Array.isArray(invAny.executionGroupIds) &&
            invAny.executionGroupIds.length > 0
              ? { executionGroupIds: invAny.executionGroupIds }
              : Array.isArray(existingMeta.executionGroupIds)
                ? { executionGroupIds: existingMeta.executionGroupIds }
                : {}),
            ...(Array.isArray(invAny.stuffingIds) &&
            invAny.stuffingIds.length > 0
              ? { stuffingIds: invAny.stuffingIds }
              : Array.isArray(existingMeta.stuffingIds)
                ? { stuffingIds: existingMeta.stuffingIds }
                : {}),
            ...(Array.isArray(invAny.shipmentIds) &&
            invAny.shipmentIds.length > 0
              ? { shipmentIds: invAny.shipmentIds }
              : Array.isArray(existingMeta.shipmentIds)
                ? { shipmentIds: existingMeta.shipmentIds }
                : {}),
            ...(Array.isArray(invAny.shipmentReferences) &&
            invAny.shipmentReferences.length > 0
              ? { shipmentReferences: invAny.shipmentReferences }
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
      shipmentId: dtoShipmentId,
      ...columnPatch
    } = dto as any;

    await invoice.update({
      ...columnPatch,
      ...(isGrouped
        ? {}
        : dtoShipmentId !== undefined
          ? { shipmentId: dtoShipmentId }
          : {}),
      metadata: updatedMetadata,
      updatedBy: user?.id || invoice.updatedBy,
    });

    return this.findOne(id, user);
  }

  /**
   * Deletes an Export Invoice
   */
  async remove(id: number, user?: any) {
    const invoice = await this.findOne(id, user);
    await invoice.destroy();
    return { success: true, message: `Invoice #${id} deleted successfully` };
  }

  /**
   * Previews next sequence / invoice number for a contract
   */
  async previewNextNumber(
    companyId: number | null,
    contractNumber?: string | null,
    manualSequence?: number | string,
  ) {
    return this.invoiceNumberService.previewNextNumber(
      companyId,
      contractNumber || 'SC000000',
      manualSequence,
    );
  }

  /**
   * Sets initial sequence manually
   */
  async setInitialSequence(companyId: number | null, sequence: number) {
    return this.invoiceNumberService.setInitialSequence(companyId, sequence);
  }

  /**
   * Gets available bank options
   */
  async getBankOptions(currency?: string) {
    return this.bankProvider.getAvailableBanks(currency);
  }

  /**
   * Uploads signature or stamp
   */
  async uploadSignatureOrStamp(file: Express.Multer.File, type: 'signature' | 'stamp') {
    return this.signatureProvider.saveUploadedFile(file, type);
  }
}
