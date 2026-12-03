import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PackingListsService } from './packing-lists.service';

describe('PackingListsService', () => {
  let service: PackingListsService;
  let mockPackingListModel: any;
  let mockShipmentModel: any;
  let mockContractModel: any;
  let mockStuffingModel: any;
  let mockExportInvoicesService: any;
  let mockPackingListNumberService: any;
  let mockSignatureProvider: any;
  let mockStuffingGroupModel: any;
  let mockStuffingGroupItemModel: any;
  let mockPackingListStuffingGroupModel: any;

  const baseInvoiceInitPayload = {
    shipmentId: 21,
    salesContractId: 50,
    purchaseContractId: 10,
    companyId: 1,
    invoiceNumber: 'EXP-030-SC50',
    sequenceNumber: 30,
    isManualFirstSequence: false,
    exportCommercialCode: 'SC50',
    invoiceDate: '2026-12-03',
    status: 'Draft',
    exporterRef: 'I.E.C. NO.0307027422',
    sellerOrderNo: 'SC-050',
    sellerOrderDate: '2026-11-01',
    otherRef: '',
    sellerDetails: { name: 'AGRICOM IMPEX', address: 'Nagpur' },
    consigneeDetails: { name: 'ACME BUYER', address: 'Dubai' },
    notifyPartyDetails: { name: 'ACME BUYER', address: 'Dubai' },
    countryOfOrigin: 'INDIA',
    countryOfFinalDestination: 'UAE',
    termsOfDeliveryPayment: 'CIF JEBEL ALI',
    carriageBy: 'SHIP',
    placeOfLoading: 'MUNDRA',
    placeOfUnloading: 'JEBEL ALI',
    finalDestination: 'UAE',
    truckNumbers: [],
    containerNumbers: ['MSCU1234567'],
    goodsItems: [
      {
        id: 1,
        shipmentId: 21,
        marksAndNos: 'M1',
        containerNo: 'MSCU1234567',
        noAndKindOfPackages: '440 BAGS',
        descriptionOfGoods: 'SESAME SEEDS',
        quantity: 22,
        quantityUnit: 'MT',
        rate: 1500,
        amount: 33000,
      },
    ],
    currency: 'USD',
    totalQuantity: 22,
    totalAmount: 33000,
    amountChargeable: 33000,
    amountInWords: 'USD THIRTY THREE THOUSAND ONLY',
    bankKey: 'HDFC',
    bankDetails: { bankName: 'HDFC BANK' },
    declaration: 'WE HEREBY CERTIFY INDIA ORIGIN',
    signatureUrl: '/sig.png',
    stampUrl: '/stamp.png',
    metadata: { businessReference: 'BR-001' },
  };

  beforeEach(() => {
    mockPackingListModel = {
      findOne: jest.fn().mockResolvedValue(null),
      findByPk: jest.fn().mockResolvedValue(null),
      findAll: jest.fn().mockResolvedValue([]),
      findAndCountAll: jest.fn().mockResolvedValue({ rows: [], count: 0 }),
      create: jest.fn().mockImplementation(async (data) => ({
        id: 501,
        ...data,
        get: () => ({ id: 501, ...data }),
        update: jest.fn().mockImplementation(async (patch) => ({
          id: 501,
          ...data,
          ...patch,
          get: () => ({ id: 501, ...data, ...patch }),
        })),
        destroy: jest.fn().mockResolvedValue(true),
      })),
    };

    mockShipmentModel = {
      findByPk: jest.fn().mockResolvedValue({
        id: 21,
        salesContractId: 50,
        status: 'Executed',
        stuffingCompleted: true,
        stuffingExecution: { id: 11, stuffingStatus: 'Completed' },
      }),
      findAll: jest.fn().mockResolvedValue([]),
    };

    mockContractModel = {
      findByPk: jest.fn().mockResolvedValue({
        id: 50,
        contractNumber: 'SC-050',
        exportCommercialCode: 'SC50',
        items: [{ origin: 'India' }],
      }),
      findAll: jest.fn().mockResolvedValue([]),
    };

    mockStuffingModel = {
      findOne: jest.fn().mockResolvedValue({
        id: 11,
        shipmentId: 21,
        netWeight: 22.0,
        grossWeight: 22.45,
        containers: [
          {
            containerNo: 'MSCU1234567',
            containerSize: '20FT',
            sealNo: 'SEAL-77',
            tareWeight: 2.2,
            netWeight: 22.0,
            grossWeight: 22.45,
          },
        ],
      }),
      findAll: jest.fn().mockResolvedValue([]),
    };

    mockExportInvoicesService = {
      initFromShipment: jest.fn().mockResolvedValue({ ...baseInvoiceInitPayload }),
      shipmentIncludeTree: jest.fn().mockReturnValue([]),
      buildCombinedInitPayload: jest.fn().mockResolvedValue({
        ...baseInvoiceInitPayload,
        isMultiShipment: true,
        stuffingGroupId: 77,
        shipmentIds: [21, 22],
        stuffingIds: [11, 12],
      }),
      parseIdList: jest.fn((input) => {
        if (!input) return [];
        if (Array.isArray(input)) return input.map(Number).filter((n) => n > 0);
        return String(input)
          .split(',')
          .map((x) => Number(x.trim()))
          .filter((n) => n > 0);
      }),
      resolveExportCommercialCode: jest.fn().mockReturnValue('SC50'),
      isStuffingCompleted: jest.fn().mockReturnValue(true),
    };

    mockPackingListNumberService = {
      previewNextNumber: jest.fn().mockResolvedValue({
        packingListNumber: 'PL-030-SC50',
        sequenceNumber: 30,
        isManualFirstSequence: false,
      }),
      consumeNextNumber: jest.fn().mockResolvedValue({
        packingListNumber: 'PL-030-SC50',
        sequenceNumber: 30,
      }),
      setInitialSequence: jest.fn().mockResolvedValue({ sequence: 30 }),
    };

    mockSignatureProvider = {
      getSignaturesForCompany: jest.fn().mockResolvedValue({
        signatureUrl: '/sig.png',
        stampUrl: '/stamp.png',
      }),
    };

    mockStuffingGroupModel = {
      findByPk: jest.fn(),
      findAll: jest.fn().mockResolvedValue([]),
    };

    mockStuffingGroupItemModel = {
      findAll: jest.fn().mockResolvedValue([]),
    };

    mockPackingListStuffingGroupModel = {
      findOne: jest.fn().mockResolvedValue(null),
      findAll: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ id: 901 }),
    };

    service = new PackingListsService(
      mockPackingListModel,
      mockShipmentModel,
      mockContractModel,
      mockStuffingModel,
      mockExportInvoicesService,
      mockPackingListNumberService,
      mockSignatureProvider,
      mockStuffingGroupModel,
      mockStuffingGroupItemModel,
      mockPackingListStuffingGroupModel,
    );
  });

  it('initFromShipment maps ERP & stuffing weights into Packing List format without financial/bank fields', async () => {
    const result: any = await service.initFromShipment(21, { companyId: 1 });

    expect(result.packingListNumber).toBe('PL-030-SC50');
    expect(result.invoiceNumber).toBeUndefined();
    expect(result.bankDetails).toBeUndefined();
    expect(result.totalAmount).toBeUndefined();
    expect(result.totalQuantity).toBe(22);
    expect(result.totalNetWeight).toBe(22);
    expect(result.totalGrossWeight).toBe(22.45);
    expect(result.totalPackages).toBe('440 BAGS');
    expect(result.goodsItems[0].netWeight).toBe(22);
    expect(result.goodsItems[0].grossWeight).toBe(22.45);
    expect(result.goodsItems[0].rate).toBeUndefined();
    expect(result.goodsItems[0].amount).toBeUndefined();
    expect(result.metadata.containerDetails).toHaveLength(1);
    expect(result.metadata.containerDetails[0].sealNo).toBe('SEAL-77');
  });

  it('initFromShipment returns existingPackingListId when a packing list already exists', async () => {
    mockPackingListModel.findAll.mockResolvedValue([
      { id: 333, packingListNumber: 'PL-031-SC50' },
    ]);

    const result: any = await service.initFromShipment(21, { companyId: 1 });
    expect(result).toEqual({
      existingPackingListId: 333,
      existingPackingListNumber: 'PL-031-SC50',
      shipmentId: 21,
    });
    expect(mockExportInvoicesService.initFromShipment).not.toHaveBeenCalled();
  });

  it('initFromMultiShipments remains independent from Export Invoice duplicate checks', async () => {
    mockShipmentModel.findAll.mockResolvedValue([
      {
        id: 21,
        salesContractId: 50,
        stuffingExecution: { id: 11, shipmentId: 21, netWeight: 11, grossWeight: 11.2 },
      },
      {
        id: 22,
        salesContractId: 50,
        stuffingExecution: { id: 12, shipmentId: 22, netWeight: 11, grossWeight: 11.25 },
      },
    ]);

    const result: any = await service.initFromMultiShipments('21,22', {
      companyId: 1,
    });

    expect(mockExportInvoicesService.buildCombinedInitPayload).toHaveBeenCalledTimes(1);
    expect(result.packingListNumber).toBe('PL-030-SC50');
    expect(result.isMultiShipment).toBe(true);
    expect(result.totalNetWeight).toBe(22);
    expect(result.totalGrossWeight).toBe(22.45);
  });

  it('create blocks duplicate Packing List when overwrite is false, and overwrites when overwrite is true', async () => {
    const existingPl: any = {
      id: 801,
      packingListNumber: 'PL-030-SC50',
      shipmentId: 21,
      salesContractId: 50,
      companyId: 1,
      metadata: {},
      get: () => existingPl,
      update: jest.fn().mockResolvedValue(true),
    };
    mockPackingListModel.findAll.mockResolvedValue([existingPl]);
    mockPackingListModel.findByPk.mockResolvedValue(existingPl);

    await expect(
      service.create(
        {
          salesContractId: 50,
          shipmentId: 21,
          goodsItems: [
            {
              marksAndNos: 'M1',
              noAndKindOfPackages: '440 BAGS',
              descriptionOfGoods: 'SESAME',
              quantity: 22,
              netWeight: 22,
              grossWeight: 22.45,
            },
          ],
        } as any,
        { id: 1, companyId: 1 },
      ),
    ).rejects.toThrow(BadRequestException);

    await service.create(
      {
        salesContractId: 50,
        shipmentId: 21,
        overwrite: true,
        goodsItems: [
          {
            marksAndNos: 'M1',
            noAndKindOfPackages: '440 BAGS',
            descriptionOfGoods: 'SESAME',
            quantity: 22,
            netWeight: 22,
            grossWeight: 22.5,
          },
        ],
      } as any,
      { id: 1, companyId: 1 },
    );

    expect(existingPl.update).toHaveBeenCalledWith(
      expect.objectContaining({
        totalNetWeight: 22,
        totalGrossWeight: 22.5,
      }),
      expect.any(Object),
    );
  });

  it('generate creates a new Packing List from shipmentId', async () => {
    const created: any = await service.generate(
      { shipmentId: 21 } as any,
      { id: 1, companyId: 1 },
    );
    expect(mockPackingListModel.create).toHaveBeenCalledTimes(1);
    expect(created.packingListNumber).toBe('PL-030-SC50');
    expect(created.totalNetWeight).toBe(22);
  });

  it('regenerate updates an existing Packing List from latest stuffing execution data', async () => {
    const mockExistingInstance = {
      id: 601,
      packingListNumber: 'PL-030-SC50',
      companyId: 1,
      shipmentId: 21,
      salesContractId: 50,
      declaration: 'EXISTING DECL',
      metadata: { initial: true },
      get: () => ({
        id: 601,
        packingListNumber: 'PL-030-SC50',
        companyId: 1,
        shipmentId: 21,
        salesContractId: 50,
        declaration: 'EXISTING DECL',
        metadata: { initial: true },
      }),
      update: jest.fn().mockImplementation(async (patch) => {
        Object.assign(mockExistingInstance, patch);
        return mockExistingInstance;
      }),
    };
    mockPackingListModel.findByPk.mockResolvedValue(mockExistingInstance);

    await service.regenerate({ id: 601 }, { id: 1, companyId: 1 });

    expect(mockExistingInstance.update).toHaveBeenCalledWith(
      expect.objectContaining({
        totalNetWeight: 22,
        totalGrossWeight: 22.45,
        totalPackages: '440 BAGS',
      }),
    );
  });

  it('findOne throws NotFoundException for cross-company tenant access or missing record', async () => {
    mockPackingListModel.findByPk.mockResolvedValueOnce(null);
    await expect(service.findOne(999, { companyId: 1 })).rejects.toThrow(
      NotFoundException,
    );

    mockPackingListModel.findByPk.mockResolvedValueOnce({
      id: 601,
      companyId: 2,
      get: () => ({ id: 601, companyId: 2 }),
    });
    await expect(service.findOne(601, { companyId: 1 })).rejects.toThrow(
      NotFoundException,
    );
  });
});
