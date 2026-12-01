import { BadRequestException } from '@nestjs/common';
import { ExportInvoicesService } from './export-invoices.service';
import { InvoiceNumberService } from './invoice-number.service';

describe('ExportInvoicesService - Single vs Combined Group Invoice', () => {
  let service: ExportInvoicesService;
  let mockInvoiceModel: any;
  let mockShipmentModel: any;
  let mockContractModel: any;
  let mockStuffingModel: any;
  let mockPurchaseContractModel: any;
  let mockBankProvider: any;
  let mockInvoiceNumberService: any;
  let mockSignatureProvider: any;
  let mockStuffingGroupModel: any;
  let mockStuffingGroupItemModel: any;
  let mockInvoiceStuffingGroupModel: any;

  const buildShipment = (
    id: number,
    ref: string,
    qty: number,
    truckNo: string,
    overrides: any = {},
  ) => ({
    id,
    companyId: 1,
    salesContractId: 50,
    shipmentReference: ref,
    quantity: qty,
    noOfContainers: 1,
    ratePerMt: 12121,
    businessTransaction: { id: 10, businessReference: 'REF-000001' },
    company: { id: 1, name: 'AGRICOM IMPEX' },
    salesContract: {
      id: 50,
      companyId: 1,
      buyerId: 101,
      contractNumber: '00125',
      contractDate: '2026-08-01',
      currencyCode: 'USD',
      bankDetails: {
        key: 'NOSTRO_USD_9',
        bankName: 'ICICI BANK LIMITED',
        accountNumber: '123456789',
        currency: 'USD',
        selectedDomesticBankId: 3,
        selectedCurrency: 'USD',
        resolvedNostroBankId: 9,
        domesticBank: {
          id: 3,
          bankName: 'ICICI BANK LIMITED',
          accountNumber: '123456789',
        },
        nostroBank: {
          id: 9,
          bankName: 'Correspondent Bank',
          accountNumber: '987654321',
        },
        formattedText: 'BANK DETAILS (USD)',
      },
      originCountry: 'Kazakhstan',
      destinationCountry: 'UAE',
      originTransportMode: 'sea',
      containerType: '40 FT',
      buyer: { id: 101, entityName: 'Buyer Corp', address: 'Dubai' },
      seller: { id: 102, entityName: 'Seller Corp', country: 'India' },
      paymentTerm: { name: '100% CAD' },
      shipmentType: { code: 'CIF' },
      items: [
        {
          id: 90,
          productId: 1,
          bagTypeId: 10,
          packingTypeId: 3,
          containerType: '20 FT',
          unitPrice: 12121,
          marking: '',
          origin: 'KAZAKHSTAN',
          quantity: 44,
          product: { id: 1, name: 'BLACK MILLET' },
          bagType: { id: 10, name: 'NEW JUTE BAG WITH INNER' },
          packingType: { id: 3, name: '15 KG' },
          bagSpecification: {},
        },
      ],
    },
    stuffingExecution: {
      id: 200 + id,
      shipmentId: id,
      stuffingStatus: 'Completed',
      executionStatus: 'Loading Completed',
      trucks: truckNo ? [{ truckNo }] : [],
      containers: [{ containerNo: `CONT-${id}` }],
    },
    ...overrides,
  });

  beforeEach(() => {
    mockInvoiceModel = {
      create: jest.fn().mockImplementation((payload: any) =>
        Promise.resolve({ id: 501, ...payload }),
      ),
      findAndCountAll: jest.fn().mockResolvedValue({ rows: [], count: 0 }),
      findByPk: jest.fn().mockResolvedValue(null),
    };
    mockShipmentModel = {
      findByPk: jest
        .fn()
        .mockImplementation((id: number) =>
          Promise.resolve(
            buildShipment(id, `SHIP-${id}`, 22, ''),
          ),
        ),
      findAll: jest.fn(),
    };
    mockContractModel = { findByPk: jest.fn(), findAll: jest.fn() };
    mockStuffingModel = { findOne: jest.fn(), findAll: jest.fn() };
    mockPurchaseContractModel = {
      findByPk: jest.fn(),
      findOne: jest.fn().mockResolvedValue(null),
      findAll: jest.fn().mockResolvedValue([]),
    };
    mockBankProvider = {
      getAvailableBanks: jest
        .fn()
        .mockResolvedValue([{ key: 'USD', details: { bankName: 'Test Bank' } }]),
    };
    mockInvoiceNumberService = {
      previewNextNumber: jest.fn().mockResolvedValue({
        invoiceNumber: 'EXP-001-00125',
        sequenceNumber: 1,
        isManualFirstSequence: false,
      }),
      consumeNextNumber: jest.fn().mockResolvedValue({
        invoiceNumber: 'EXP-001-00125',
        sequenceNumber: 1,
      }),
    };
    mockSignatureProvider = {
      getSignaturesForCompany: jest.fn().mockResolvedValue({}),
    };
    mockStuffingGroupModel = { findByPk: jest.fn() };
    mockStuffingGroupItemModel = { findAll: jest.fn().mockResolvedValue([]) };
    mockInvoiceStuffingGroupModel = {
      findAll: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ id: 88 }),
    };

    service = new ExportInvoicesService(
      mockInvoiceModel,
      mockShipmentModel,
      mockContractModel,
      mockStuffingModel,
      mockPurchaseContractModel,
      mockBankProvider,
      mockInvoiceNumberService,
      mockSignatureProvider,
      mockStuffingGroupModel,
      mockStuffingGroupItemModel,
      mockInvoiceStuffingGroupModel,
    );
  });

  it('keeps single-shipment initFromShipment untouched and single-row', async () => {
    const sh1 = buildShipment(21, '00125/1/C1/AUG/26', 22, 'TRK-1');
    mockShipmentModel.findByPk.mockResolvedValue(sh1);

    const res: any = await service.initFromShipment(21, { companyId: 1 });

    expect(res.shipmentId).toBe(21);
    expect(res.isMultiShipment).toBeUndefined();
    expect(res.stuffingGroupId).toBeUndefined();
    expect(res.goodsItems).toHaveLength(1);
    expect(res.goodsItems[0].containerNo).toBe('CONT-21');
    expect(res.totalQuantity).toBe(22);
    expect(res.totalAmount).toBe(266662);
    expect(res.bankDetails).toEqual(sh1.salesContract.bankDetails);
    expect(res.bankKey).toBe(sh1.salesContract.bankDetails.key);
  });

  it('keeps an invoice bank override instead of replacing it with the contract bank', async () => {
    const bankDetails = {
      key: 'NOSTRO_USD_10',
      bankName: 'Alternate Bank',
      accountNumber: '987654321',
      currency: 'USD',
      formattedText: 'INVOICE BANK DETAILS',
    };
    mockContractModel.findByPk.mockResolvedValue({
      id: 50,
      contractNumber: '00125',
      exportCommercialCode: '00125',
      bankDetails,
    });

    await service.create(
      {
        salesContractId: 50,
        shipmentId: 21,
        bankKey: bankDetails.key,
        bankDetails,
        goodsItems: [],
      } as any,
      { id: 1, companyId: 1 },
    );

    expect(mockInvoiceModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        bankKey: bankDetails.key,
        bankDetails: expect.objectContaining(bankDetails),
      }),
      expect.any(Object),
    );
    expect(mockBankProvider.getAvailableBanks).not.toHaveBeenCalled();
  });

  it('uses the linked Sales Contract bank snapshot when no invoice override is provided', async () => {
    const bankDetails = {
      key: 'NOSTRO_USD_9',
      bankName: 'ICICI BANK LIMITED',
      accountNumber: '123456789',
      currency: 'USD',
      formattedText: 'BANK DETAILS (USD)',
    };
    mockContractModel.findByPk.mockResolvedValue({
      id: 50,
      contractNumber: '00125',
      exportCommercialCode: '00125',
      bankDetails,
    });

    await service.create(
      {
        salesContractId: 50,
        shipmentId: 21,
        goodsItems: [],
      } as any,
      { id: 1, companyId: 1 },
    );

    expect(mockInvoiceModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        bankKey: bankDetails.key,
        bankDetails: expect.objectContaining(bankDetails),
      }),
      expect.any(Object),
    );
  });

  it('rejects an invoice whose Sales Contract does not match its shipment', async () => {
    await expect(
      service.create(
        {
          salesContractId: 99,
          shipmentId: 21,
          goodsItems: [],
        } as any,
        { id: 1, companyId: 1 },
      ),
    ).rejects.toThrow(
      'Export Invoice Sales Contract must match the linked shipment.',
    );
    expect(mockInvoiceNumberService.consumeNextNumber).not.toHaveBeenCalled();
  });

  it('calculates package count from MT quantity and KG packing type', async () => {
    const shipment = buildShipment(21, '00125/1/C1/AUG/26', 84, 'TRK-1');
    shipment.salesContract.items[0].packingType = {
      id: 25,
      name: '25 KG',
    };
    mockShipmentModel.findByPk.mockResolvedValue(shipment);

    const result: any = await service.initFromShipment(21, { companyId: 1 });

    expect(result.goodsItems[0]).toMatchObject({
      quantity: 84,
      noAndKindOfPackages:
        '3360 BAGS\nPACKING:\nNEW JUTE BAG WITH INNER\nOF 25 KG EACH',
    });
  });

  it('merges combined identical shipments into one aggregated Goods row with exact Packages and Description formulas', async () => {
    const sh1 = buildShipment(21, '00125/1/C1/AUG/26', 22, '');
    const sh2 = buildShipment(22, '00125/2/C1/AUG/26', 22, '');
    mockStuffingGroupModel.findByPk.mockResolvedValue({
      id: 77,
      groupReference: 'SEG-00125-21',
      transportCategory: 'sea',
      items: [
        { sequenceOrder: 1, shipment: sh1, shipmentStuffing: sh1.stuffingExecution },
        { sequenceOrder: 2, shipment: sh2, shipmentStuffing: sh2.stuffingExecution },
      ],
    });

    const res: any = await service.initFromStuffingGroup(77, { companyId: 1 });

    expect(res.isMultiShipment).toBe(true);
    expect(res.stuffingGroupId).toBe(77);
    expect(res.shipmentIds).toEqual([21, 22]);
    expect(res.goodsItems).toHaveLength(1);
    expect(res.goodsItems[0]).toMatchObject({
      containerNo: '',
      noAndKindOfPackages: '2933 BAGS\nPACKING:\nNEW JUTE BAG WITH INNER\nOF 15 KG EACH',
      descriptionOfGoods: '2 × 20 FT CONTAINERS\nOF\nBLACK MILLET',
      marksAndNos: '',
      quantity: 44,
      rate: 12121,
      amount: 533324,
      shipmentReferences: ['00125/1/C1/AUG/26', '00125/2/C1/AUG/26'],
    });
    expect(res.totalQuantity).toBe(44);
    expect(res.totalAmount).toBe(533324);

    // When Sales Contract item has marking, populate Marks & Nos. with only that marking
    sh1.salesContract.items[0].marking = 'Agricom Brand 15 Kg';
    const resWithMarking: any = await service.initFromStuffingGroup(77, { companyId: 1 });
    expect(resWithMarking.goodsItems[0].marksAndNos).toBe('AGRICOM BRAND 15 KG');
  });

  it('splits Goods rows only when commercial values or item attributes differ', async () => {
    const sh1 = buildShipment(21, '00125/1/C1/AUG/26', 22, '', { ratePerMt: 500 });
    const sh2 = buildShipment(22, '00125/2/C1/AUG/26', 22, '', { ratePerMt: 550 });
    mockStuffingGroupModel.findByPk.mockResolvedValue({
      id: 78,
      groupReference: 'SEG-00125-21',
      transportCategory: 'sea',
      items: [
        { sequenceOrder: 1, shipment: sh1, shipmentStuffing: sh1.stuffingExecution },
        { sequenceOrder: 2, shipment: sh2, shipmentStuffing: sh2.stuffingExecution },
      ],
    });

    const resRateSplit: any = await service.initFromStuffingGroup(78, { companyId: 1 });
    expect(resRateSplit.goodsItems).toHaveLength(2);
    expect(resRateSplit.goodsItems[0].rate).toBe(500);
    expect(resRateSplit.goodsItems[1].rate).toBe(550);
    expect(resRateSplit.totalQuantity).toBe(44);

    // Distinct contract items for the same product (different packing & rate) remain separate rows
    const shA = buildShipment(31, '00125/1/C1/AUG/26', 22, '');
    const shB = buildShipment(32, '00125/2/C1/AUG/26', 22, '');
    shA.salesContract.items = [
      {
        id: 91,
        productId: 1,
        bagTypeId: 10,
        packingTypeId: 3,
        containerType: '20 FT',
        unitPrice: 500,
        quantity: 22,
        product: { id: 1, name: 'BLACK MILLET' },
        bagType: { id: 10, name: 'NEW JUTE BAG WITH INNER' },
        packingType: { id: 3, name: '15 KG' },
      },
      {
        id: 92,
        productId: 1,
        bagTypeId: 5,
        packingTypeId: 5,
        containerType: '40 FT',
        unitPrice: 600,
        quantity: 22,
        product: { id: 1, name: 'BLACK MILLET' },
        bagType: { id: 5, name: 'NEW PP BAGS' },
        packingType: { id: 5, name: '25 KG' },
      },
    ];
    shB.salesContract = shA.salesContract;
    mockShipmentModel.findAll.mockResolvedValue([shA, shB]);

    const resItemSplit: any = await service.initFromMultiShipments('31,32', { companyId: 1 });
    expect(resItemSplit.goodsItems).toHaveLength(2);
    expect(resItemSplit.goodsItems[0].descriptionOfGoods).toContain('20 FT');
    expect(resItemSplit.goodsItems[0].descriptionOfGoods).toContain('BLACK MILLET');
    expect(resItemSplit.goodsItems[1].descriptionOfGoods).toContain('40 FT');
    expect(resItemSplit.goodsItems[1].descriptionOfGoods).toContain('BLACK MILLET');
    expect(resItemSplit.totalQuantity).toBe(44);
  });

  it('rejects combining contract items when multiple distinct Products exist', async () => {
    const shA = buildShipment(31, '00125/1/C1/AUG/26', 22, '');
    const shB = buildShipment(32, '00125/2/C1/AUG/26', 22, '');
    shA.salesContract.items = [
      {
        id: 91,
        productId: 1,
        bagTypeId: 10,
        packingTypeId: 3,
        containerType: '20 FT',
        unitPrice: 500,
        quantity: 22,
        product: { id: 1, name: 'BLACK MILLET' },
      },
      {
        id: 92,
        productId: 2,
        bagTypeId: 5,
        packingTypeId: 5,
        containerType: '40 FT',
        unitPrice: 600,
        quantity: 22,
        product: { id: 2, name: 'WHITE MUSTARD' },
      },
    ];
    shB.salesContract = shA.salesContract;
    mockShipmentModel.findAll.mockResolvedValue([shA, shB]);

    await expect(
      service.initFromMultiShipments('31,32', { companyId: 1 }),
    ).rejects.toThrow(
      'Combined Export Invoice can only be generated for same Buyer and same Product.',
    );
  });

  it('returns existingInvoiceId when StuffingExecutionGroup already has an Export Invoice and blocks duplicates', async () => {
    const sh1 = buildShipment(21, '00125/1/C1/AUG/26', 22, '');
    const sh2 = buildShipment(22, '00125/2/C1/AUG/26', 22, '');
    mockStuffingGroupModel.findByPk.mockResolvedValue({
      id: 77,
      groupReference: 'SEG-00125-21',
      transportCategory: 'sea',
      items: [
        { sequenceOrder: 1, shipment: sh1, shipmentStuffing: sh1.stuffingExecution },
        { sequenceOrder: 2, shipment: sh2, shipmentStuffing: sh2.stuffingExecution },
      ],
    });
    mockInvoiceStuffingGroupModel.findAll.mockResolvedValue([
      { exportInvoiceId: 999, stuffingGroupId: 77 },
    ]);
    mockInvoiceModel.findByPk.mockResolvedValue({
      id: 999,
      invoiceNumber: 'EXP-010-00125',
    });

    const initRes: any = await service.initFromStuffingGroup(77, { companyId: 1 });
    expect(initRes).toMatchObject({
      existingInvoiceId: 999,
      existingInvoiceNumber: 'EXP-010-00125',
      isMultiShipment: true,
      stuffingGroupId: 77,
    });

    await expect(
      service.create(
        {
          salesContractId: 50,
          shipmentId: 21,
          stuffingGroupId: 77,
          shipmentIds: [21, 22],
          goodsItems: [],
        } as any,
        { id: 1, companyId: 1 },
      ),
    ).rejects.toThrow(
      'A combined Export Invoice (EXP-010-00125) already exists for Stuffing Execution Group #77.',
    );
  });

  it('rejects combined invoice init across different Sales Contracts', async () => {
    const sh1 = buildShipment(21, '00125/1/C1/AUG/26', 22, 'TRK-1');
    const sh2 = buildShipment(22, '00126/1/C1/AUG/26', 22, 'TRK-2');
    sh2.salesContractId = 99;
    mockShipmentModel.findAll.mockResolvedValue([sh1, sh2]);

    await expect(
      service.initFromMultiShipments('21,22', { companyId: 1 }),
    ).rejects.toThrow(
      'Combined Export Invoice is allowed only for shipments belonging to the same Sales Contract.',
    );
  });

  it('creates ExportInvoiceStuffingGroup link only for multi-shipment invoices', async () => {
    await service.create(
      {
        salesContractId: 50,
        shipmentId: 21,
        goodsItems: [
          {
            marksAndNos: 'M1',
            containerNo: 'C1',
            noAndKindOfPackages: '440 BAGS',
            descriptionOfGoods: 'BLACK MILLET',
            quantity: 22,
            rate: 500,
            amount: 11000,
          },
        ],
      } as any,
      { id: 1, companyId: 1 },
    );
    expect(mockInvoiceStuffingGroupModel.create).not.toHaveBeenCalled();

    await service.create(
      {
        salesContractId: 50,
        shipmentId: 21,
        stuffingGroupId: 77,
        shipmentIds: [21, 22],
        goodsItems: [
          {
            shipmentId: 21,
            shipmentReference: '00125/1/C1/AUG/26, 00125/2/C1/AUG/26',
            shipmentReferences: ['00125/1/C1/AUG/26', '00125/2/C1/AUG/26'],
            marksAndNos: '00125/1/C1/AUG/26\n00125/2/C1/AUG/26',
            containerNo: '',
            noAndKindOfPackages: '2933 BAGS\nPACKING:\nNEW JUTE BAG WITH INNER\nOF 15 KG EACH',
            descriptionOfGoods: '2 × 20 FT CONTAINERS\nOF\nBLACK MILLET',
            quantity: 44,
            rate: 500,
            amount: 22000,
          },
        ],
      } as any,
      { id: 1, companyId: 1 },
    );
    expect(mockInvoiceStuffingGroupModel.create).toHaveBeenCalledWith({
      exportInvoiceId: 501,
      stuffingGroupId: 77,
      shipmentIds: [21, 22],
    });
  });

  describe('Phase 4 - Manual Combined Export Invoice by stuffingIds', () => {
    it('supports initFromMultiStuffings across different stuffing dates for same Buyer, Product, and Sales Contract', async () => {
      const sh1 = buildShipment(21, '00125/1/C1/AUG/26', 22, 'MH31AB1111');
      const sh2 = buildShipment(22, '00125/2/C1/AUG/26', 22, 'MH31AB2222');
      sh1.stuffingExecution.id = 12;
      sh1.stuffingExecution.stuffingDate = '2026-11-28';
      sh2.stuffingExecution.id = 14;
      sh2.stuffingExecution.stuffingDate = '2026-11-30';

      mockStuffingModel.findAll.mockResolvedValue([
        sh1.stuffingExecution,
        sh2.stuffingExecution,
      ]);
      mockShipmentModel.findAll.mockResolvedValue([sh1, sh2]);

      const res: any = await service.initFromMultiStuffings('12,14', {
        companyId: 1,
      });

      expect(res.isMultiShipment).toBe(true);
      expect(res.stuffingIds).toEqual([12, 14]);
      expect(res.shipmentIds).toEqual([21, 22]);
      expect(res.truckNumbers).toEqual(['MH31AB1111', 'MH31AB2222']);
      expect(res.containerNumbers).toEqual(['CONT-21', 'CONT-22']);
      expect(res.goodsItems).toHaveLength(1);
      expect(res.totalQuantity).toBe(44);
      expect(res.invoiceNumber).toBe('EXP-001-00125');
      expect(res.sequenceNumber).toBe(1);
      expect(mockInvoiceNumberService.previewNextNumber).toHaveBeenCalledWith(
        1,
        '00125',
        undefined,
      );
    });

    it('delegates single stuffingId to untouched single-shipment initFromShipment flow', async () => {
      const sh1 = buildShipment(21, '00125/1/C1/AUG/26', 22, 'TRK-1');
      sh1.stuffingExecution.id = 12;
      mockStuffingModel.findAll.mockResolvedValue([sh1.stuffingExecution]);
      mockShipmentModel.findByPk.mockResolvedValue(sh1);

      const res: any = await service.initFromMultiStuffings('12', {
        companyId: 1,
      });

      expect(res.shipmentId).toBe(21);
      expect(res.isMultiShipment).toBeUndefined();
      expect(res.invoiceNumber).toBe('EXP-001-00125');
      expect(res.sequenceNumber).toBe(1);
      expect(mockShipmentModel.findByPk).toHaveBeenCalledWith(
        21,
        expect.anything(),
      );
    });

    it('rejects initFromMultiStuffings when stuffing is missing, not completed, or already invoiced', async () => {
      mockStuffingModel.findAll.mockResolvedValue([]);
      await expect(
        service.initFromMultiStuffings('12,99', { companyId: 1 }),
      ).rejects.toThrow('Stuffing execution #12 not found');

      mockStuffingModel.findAll.mockResolvedValue([
        {
          id: 12,
          shipmentId: 21,
          stuffingStatus: 'Draft',
          executionStatus: 'Pending',
        },
        {
          id: 14,
          shipmentId: 22,
          stuffingStatus: 'Completed',
          executionStatus: 'Loading Completed',
        },
      ]);
      await expect(
        service.initFromMultiStuffings('12,14', { companyId: 1 }),
      ).rejects.toThrow(
        'Stuffing execution #12 must be completed before generating an Export Invoice.',
      );

      const sh1 = buildShipment(21, '00125/1/C1/AUG/26', 22, 'TRK-1');
      const sh2 = buildShipment(22, '00125/2/C1/AUG/26', 22, 'TRK-2');
      sh1.stuffingExecution.id = 12;
      sh2.stuffingExecution.id = 14;
      mockStuffingModel.findAll.mockResolvedValue([
        sh1.stuffingExecution,
        sh2.stuffingExecution,
      ]);
      mockShipmentModel.findAll.mockResolvedValue([sh1, sh2]);
      mockInvoiceStuffingGroupModel.findAll.mockResolvedValue([
        {
          exportInvoiceId: 700,
          stuffingGroupId: null,
          shipmentIds: [21, 99],
        },
      ]);
      mockInvoiceModel.findByPk.mockResolvedValue({
        id: 700,
        invoiceNumber: 'EXP-031-00125',
        status: 'Issued',
      });

      await expect(
        service.initFromMultiStuffings('12,14', { companyId: 1 }),
      ).rejects.toThrow(
        'Export Invoice (EXP-031-00125) has already been generated for one or more selected stuffing executions.',
      );
    });

    it('validates Buyer, Product, Sales Contract, duplicates, and maps all stuffings transactionally on create()', async () => {
      const mockTx = { LOCK: { UPDATE: 'UPDATE' } };
      mockInvoiceModel.sequelize = {
        transaction: jest.fn((fn: any) => fn(mockTx)),
      };

      await expect(
        service.create(
          {
            salesContractId: 50,
            shipmentId: 21,
            stuffingIds: [12, 12],
            goodsItems: [],
          } as any,
          { id: 1, companyId: 1 },
        ),
      ).rejects.toThrow('Duplicate stuffing IDs are not allowed.');

      const sh1 = buildShipment(21, '00125/1/C1/AUG/26', 22, 'TRK-1');
      const sh2 = buildShipment(22, '00125/2/C1/AUG/26', 22, 'TRK-2');
      sh1.stuffingExecution.id = 12;
      sh2.stuffingExecution.id = 14;
      mockStuffingModel.findAll.mockResolvedValue([
        sh1.stuffingExecution,
        sh2.stuffingExecution,
      ]);
      mockShipmentModel.findAll.mockResolvedValue([sh1, sh2]);

      const created: any = await service.create(
        {
          salesContractId: 50,
          shipmentId: 21,
          stuffingIds: [12, 14],
          shipmentIds: [21, 22],
          goodsItems: [
            {
              marksAndNos: '',
              containerNo: '',
              noAndKindOfPackages: '440 BAGS',
              descriptionOfGoods: '2 TRUCKS\nOF\nBLACK MILLET',
              quantity: 44,
              rate: 500,
              amount: 22000,
            },
          ],
        } as any,
        { id: 1, companyId: 1 },
      );

      expect(mockInvoiceModel.sequelize.transaction).toHaveBeenCalledTimes(1);
      expect(created.metadata.stuffingIds).toEqual([12, 14]);
      expect(created.metadata.shipmentIds).toEqual([21, 22]);
      expect(created.metadata.shipmentReferences).toEqual([
        '00125/1/C1/AUG/26',
        '00125/2/C1/AUG/26',
      ]);
      expect(mockInvoiceStuffingGroupModel.create).toHaveBeenCalledWith(
        {
          exportInvoiceId: 501,
          stuffingGroupId: null,
          shipmentIds: [21, 22],
        },
        { transaction: mockTx },
      );
    });

    it('acquires FOR UPDATE locks before checking duplicates, skips sequence consumption on duplicate rejection, and stays permanently locked even on Cancelled invoices', async () => {
      const mockTx = { LOCK: { UPDATE: 'UPDATE' } };
      const callOrder: string[] = [];
      mockInvoiceModel.sequelize = {
        transaction: jest.fn((fn: any) => fn(mockTx)),
      };
      mockShipmentModel.findAll.mockImplementation(async (opts: any) => {
        if (opts?.lock === 'UPDATE') {
          callOrder.push('lock_shipments');
        }
        return [];
      });
      mockStuffingModel.findAll.mockImplementation(async (opts: any) => {
        if (opts?.lock === 'UPDATE') {
          callOrder.push('lock_stuffings');
        }
        return [];
      });
      mockInvoiceStuffingGroupModel.findAll.mockImplementation(async () => {
        callOrder.push('check_active_invoices');
        return [{ exportInvoiceId: 888, shipmentIds: [21] }];
      });
      mockInvoiceModel.findByPk.mockResolvedValue({
        id: 888,
        invoiceNumber: 'EXP-099-00125',
        status: 'Issued',
      });

      await expect(
        service.create(
          {
            salesContractId: 50,
            shipmentId: 21,
            goodsItems: [],
          } as any,
          { id: 1, companyId: 1 },
        ),
      ).rejects.toThrow(
        'This stuffing execution has already been linked to Export Invoice EXP-099-00125.',
      );

      expect(callOrder.slice(0, 3)).toEqual([
        'lock_shipments',
        'lock_stuffings',
        'check_active_invoices',
      ]);
      expect(mockInvoiceNumberService.consumeNextNumber).not.toHaveBeenCalled();

      // Even when linked invoice is Cancelled, stuffing remains permanently locked
      mockInvoiceModel.findByPk.mockResolvedValue({
        id: 888,
        invoiceNumber: 'EXP-099-00125',
        status: 'Cancelled',
      });
      await expect(
        service.create(
          {
            salesContractId: 50,
            shipmentId: 21,
            goodsItems: [],
          } as any,
          { id: 1, companyId: 1 },
        ),
      ).rejects.toThrow(
        'This stuffing execution has already been linked to Export Invoice EXP-099-00125.',
      );
      expect(mockInvoiceNumberService.consumeNextNumber).not.toHaveBeenCalled();
    });

    it('hydrates mapped shipments across findOne and update using ExportInvoiceStuffingGroup instead of only primary shipment_id', async () => {
      const sh1 = buildShipment(21, '00125/1/C1/AUG/26', 22, 'TRK-1', {
        businessTransaction: { id: 10, businessReference: 'REF-000001' },
      });
      const sh2 = buildShipment(22, '00125/2/C1/AUG/26', 22, 'TRK-2', {
        businessTransaction: { id: 10, businessReference: 'REF-000002' },
      });
      sh1.stuffingExecution.id = 12;
      sh2.stuffingExecution.id = 14;
      mockShipmentModel.findAll.mockResolvedValue([sh1, sh2]);

      const store: Record<string, any> = {
        id: 777,
        invoiceNumber: 'EXP-055-00125',
        shipmentId: 21,
        salesContractId: 50,
        status: 'Draft',
        currency: 'USD',
        metadata: {
          isMultiShipment: true,
          stuffingIds: [12, 14],
          shipmentIds: [21, 22],
        },
        stuffingGroupLink: {
          id: 90,
          exportInvoiceId: 777,
          stuffingGroupId: null,
          shipmentIds: [21, 22],
        },
      };
      const fakeInvoice: any = {
        ...store,
        get: () => ({ ...store }),
        setDataValue: (k: string, v: any) => {
          fakeInvoice[k] = v;
        },
        update: jest.fn(async (patch: any) => {
          Object.assign(store, patch);
          Object.assign(fakeInvoice, patch);
        }),
      };
      mockInvoiceModel.findByPk.mockResolvedValue(fakeInvoice);

      const loaded: any = await service.findOne(777, { companyId: 1 });
      expect(loaded.isMultiShipment).toBe(true);
      expect(loaded.shipmentIds).toEqual([21, 22]);
      expect(loaded.stuffingIds).toEqual([12, 14]);
      expect(loaded.shipmentReferences).toEqual([
        '00125/1/C1/AUG/26',
        '00125/2/C1/AUG/26',
      ]);
      expect(loaded.shipments).toHaveLength(2);
      expect(loaded.businessReference).toBe('REF-000001, REF-000002');

      // Status-only update (e.g., Issue Invoice) preserves grouping metadata and returns mapped data
      const updated: any = await service.update(
        777,
        { status: 'Issued' } as any,
        { id: 1, companyId: 1 },
      );
      expect(updated.status).toBe('Issued');
      expect(updated.metadata.isMultiShipment).toBe(true);
      expect(updated.metadata.stuffingIds).toEqual([12, 14]);
      expect(updated.metadata.shipmentIds).toEqual([21, 22]);
      expect(updated.shipments).toHaveLength(2);
    });

    it('auto-populates invoiceNumber and sequenceNumber identically via previewNextNumber for executionGroupIds as well', async () => {
      const sh1 = buildShipment(21, '00125/1/C1/AUG/26', 22, 'TRK-1');
      const sh2 = buildShipment(22, '00125/2/C1/AUG/26', 22, 'TRK-2');
      sh1.stuffingExecution.id = 12;
      sh2.stuffingExecution.id = 14;
      mockStuffingGroupModel.findAll = jest.fn().mockResolvedValue([
        {
          id: 77,
          items: [
            { sequenceOrder: 1, shipment: sh1, shipmentStuffing: sh1.stuffingExecution },
          ],
        },
        {
          id: 78,
          items: [
            { sequenceOrder: 2, shipment: sh2, shipmentStuffing: sh2.stuffingExecution },
          ],
        },
      ]);

      const res: any = await service.initFromExecutionGroups('77,78', {
        companyId: 1,
      });
      expect(res.isMultiShipment).toBe(true);
      expect(res.executionGroupIds).toEqual([77, 78]);
      expect(res.invoiceNumber).toBe('EXP-001-00125');
      expect(res.sequenceNumber).toBe(1);
      expect(mockInvoiceNumberService.previewNextNumber).toHaveBeenCalledWith(
        1,
        '00125',
        undefined,
      );
    });

    it('uses single InvoiceNumberService source of truth across init and create without double-incrementing sequence', async () => {
      const seqState = {
        companyId: 1,
        prefix: 'EXP',
        currentSequence: 30,
        paddingLength: 3,
        save: jest.fn().mockResolvedValue(undefined),
      };
      const realSequenceModel: any = {
        findOne: jest.fn().mockResolvedValue(seqState),
        create: jest.fn(),
      };
      const realInvNumService = new InvoiceNumberService(
        realSequenceModel,
        mockInvoiceModel,
      );
      const svcWithRealNum = new ExportInvoicesService(
        mockInvoiceModel,
        mockShipmentModel,
        mockContractModel,
        mockStuffingModel,
        mockPurchaseContractModel,
        mockBankProvider,
        realInvNumService,
        mockSignatureProvider,
        mockStuffingGroupModel,
        mockStuffingGroupItemModel,
        mockInvoiceStuffingGroupModel,
      );

      const sh1 = buildShipment(21, '00125/1/C1/AUG/26', 22, 'TRK-1');
      const sh2 = buildShipment(22, '00125/2/C1/AUG/26', 22, 'TRK-2');
      sh1.stuffingExecution.id = 12;
      sh2.stuffingExecution.id = 14;
      mockShipmentModel.findByPk.mockResolvedValue(sh1);
      mockStuffingModel.findAll.mockResolvedValue([
        sh1.stuffingExecution,
        sh2.stuffingExecution,
      ]);
      mockShipmentModel.findAll.mockResolvedValue([sh1, sh2]);

      const singleInit: any = await svcWithRealNum.initFromShipment(21, {
        companyId: 1,
      });
      const multiInit: any = await svcWithRealNum.initFromMultiStuffings(
        '12,14',
        { companyId: 1 },
      );

      expect(singleInit.sequenceNumber).toBe(31);
      expect(singleInit.invoiceNumber).toBe('EXP-031-00125');
      expect(multiInit.sequenceNumber).toBe(31);
      expect(multiInit.invoiceNumber).toBe('EXP-031-00125');

      const created: any = await svcWithRealNum.create(
        {
          salesContractId: 50,
          shipmentId: 21,
          stuffingIds: [12, 14],
          shipmentIds: [21, 22],
          invoiceNumber: multiInit.invoiceNumber,
          sequenceNumber: multiInit.sequenceNumber,
          goodsItems: [],
        } as any,
        { id: 1, companyId: 1 },
      );

      expect(created.invoiceNumber).toBe('EXP-031-00125');
      expect(created.sequenceNumber).toBe(31);
      expect(seqState.currentSequence).toBe(31);

      const nextInitAfterSave: any = await svcWithRealNum.initFromShipment(21, {
        companyId: 1,
      });
      expect(nextInitAfterSave.sequenceNumber).toBe(32);
      expect(nextInitAfterSave.invoiceNumber).toBe('EXP-032-00125');
    });

    it('rejects direct API create({ stuffingIds }) with 400 BadRequestException on Buyer, Product, or Sales Contract mismatch', async () => {
      const sh1 = buildShipment(21, '00125/1/C1/AUG/26', 22, 'TRK-1');
      sh1.stuffingExecution.id = 12;

      // 1. Different Buyer (even if contractId were coerced in request body) -> 400
      const shDiffBuyer = buildShipment(28, '00125/2/C1/AUG/26', 22, 'TRK-2');
      shDiffBuyer.stuffingExecution.id = 18;
      shDiffBuyer.salesContract = {
        ...shDiffBuyer.salesContract,
        buyerId: 999,
        buyer: { id: 999, entityName: 'Different Buyer Ltd' },
      };
      mockStuffingModel.findAll.mockResolvedValue([
        sh1.stuffingExecution,
        shDiffBuyer.stuffingExecution,
      ]);
      mockShipmentModel.findAll.mockResolvedValue([sh1, shDiffBuyer]);

      await expect(
        service.create({ stuffingIds: [12, 18] } as any, { companyId: 1 }),
      ).rejects.toThrow(BadRequestException);

      // 2. Same Buyer + Different Product -> 400
      const shDiffProduct = buildShipment(
        29,
        '00125/3/C1/AUG/26',
        22,
        'TRK-3',
      );
      shDiffProduct.stuffingExecution.id = 19;
      shDiffProduct.salesContract = {
        ...shDiffProduct.salesContract,
        items: [
          {
            id: 95,
            productId: 2,
            unitPrice: 12121,
            product: { id: 2, name: 'WHITE MUSTARD' },
          },
        ],
      };
      mockStuffingModel.findAll.mockResolvedValue([
        sh1.stuffingExecution,
        shDiffProduct.stuffingExecution,
      ]);
      mockShipmentModel.findAll.mockResolvedValue([sh1, shDiffProduct]);

      await expect(
        service.create({ stuffingIds: [12, 19] } as any, { companyId: 1 }),
      ).rejects.toThrow(
        'Combined Export Invoice can only be generated for same Buyer and same Product.',
      );

      // 3. Same Buyer + Same Product + Different Sales Contract -> 400
      const shDiffContract = buildShipment(
        30,
        '00126/1/C1/AUG/26',
        22,
        'TRK-4',
        { salesContractId: 99 },
      );
      shDiffContract.stuffingExecution.id = 20;
      shDiffContract.salesContract = { ...shDiffContract.salesContract, id: 99 };
      mockStuffingModel.findAll.mockResolvedValue([
        sh1.stuffingExecution,
        shDiffContract.stuffingExecution,
      ]);
      mockShipmentModel.findAll.mockResolvedValue([sh1, shDiffContract]);

      await expect(
        service.create({ stuffingIds: [12, 20] } as any, { companyId: 1 }),
      ).rejects.toThrow(
        'Combined Export Invoice is allowed only for shipments belonging to the same Sales Contract.',
      );
      expect(mockInvoiceNumberService.consumeNextNumber).not.toHaveBeenCalled();
    });

    it('uses independent exportCommercialCode (00125) for EXP-{SEQ}-{CODE} while keeping contractNumber (AA.12627) as sellerOrderNo', async () => {
      const seqState = {
        companyId: 1,
        prefix: 'EXP',
        currentSequence: 30,
        paddingLength: 3,
        save: jest.fn().mockResolvedValue(undefined),
      };
      const realSequenceModel: any = {
        findOne: jest.fn().mockResolvedValue(seqState),
        create: jest.fn(),
      };
      const realInvNumService = new InvoiceNumberService(
        realSequenceModel,
        mockInvoiceModel,
      );
      const svcWithRealNum = new ExportInvoicesService(
        mockInvoiceModel,
        mockShipmentModel,
        mockContractModel,
        mockStuffingModel,
        mockPurchaseContractModel,
        mockBankProvider,
        realInvNumService,
        mockSignatureProvider,
        mockStuffingGroupModel,
        mockStuffingGroupItemModel,
        mockInvoiceStuffingGroupModel,
      );

      const sh1 = buildShipment(31, 'AA.12627/1/C1/AUG/26', 22, 'TRK-1');
      const sh2 = buildShipment(32, 'AA.12627/2/C1/AUG/26', 22, 'TRK-2');
      sh1.salesContract.contractNumber = 'AA.12627';
      sh1.salesContract.exportCommercialCode = '00125';
      sh2.salesContract.contractNumber = 'AA.12627';
      sh2.salesContract.exportCommercialCode = '00125';
      sh1.stuffingExecution.id = 131;
      sh2.stuffingExecution.id = 132;

      mockShipmentModel.findByPk.mockResolvedValue(sh1);
      mockStuffingModel.findAll.mockResolvedValue([
        sh1.stuffingExecution,
        sh2.stuffingExecution,
      ]);
      mockShipmentModel.findAll.mockResolvedValue([sh1, sh2]);
      mockContractModel.findByPk.mockResolvedValue({
        id: 50,
        contractNumber: 'AA.12627',
        exportCommercialCode: '00125',
      });

      const singleInit: any = await svcWithRealNum.initFromShipment(31, {
        companyId: 1,
      });
      expect(singleInit.invoiceNumber).toBe('EXP-031-00125');
      expect(singleInit.exportCommercialCode).toBe('00125');
      expect(singleInit.sellerOrderNo).toBe('AA.12627');

      const multiInit: any = await svcWithRealNum.initFromMultiStuffings(
        '131,132',
        { companyId: 1 },
      );
      expect(multiInit.invoiceNumber).toBe('EXP-031-00125');
      expect(multiInit.exportCommercialCode).toBe('00125');
      expect(multiInit.sellerOrderNo).toBe('AA.12627');

      // Direct create omitting invoiceNumber must still format suffix using 00125 while storing sellerOrderNo = AA.12627
      const created1: any = await svcWithRealNum.create(
        {
          salesContractId: 50,
          shipmentId: 31,
          stuffingIds: [131],
          shipmentIds: [31],
          sellerOrderNo: 'AA.12627',
          goodsItems: [],
        } as any,
        { id: 1, companyId: 1 },
      );
      expect(created1.invoiceNumber).toBe('EXP-031-00125');
      expect(created1.sellerOrderNo).toBe('AA.12627');

      const created2: any = await svcWithRealNum.create(
        {
          salesContractId: 50,
          shipmentId: 32,
          stuffingIds: [132],
          shipmentIds: [32],
          sellerOrderNo: 'AA.12627',
          goodsItems: [],
        } as any,
        { id: 1, companyId: 1 },
      );
      expect(created2.invoiceNumber).toBe('EXP-032-00125');
      expect(created2.sellerOrderNo).toBe('AA.12627');
    });
  });
});
