/// <reference types="jest" />

import { BadRequestException } from '@nestjs/common';
import { SalesContractService } from './sales-contract.service';
import { Partner } from '../masters/partner/partner.model';
import { ShipmentType } from '../masters/shipment-type/shipment-type.model';
import { PaymentTerm } from '../masters/payment-term/payment-term.model';
import { Product } from '../masters/product/product.model';
import { BagType } from '../masters/bag-specs/models/bag-type.model';
import { PackingType } from '../masters/bag-specs/models/packing-type.model';
import { Enquiry } from '../enquiries/models/enquiry.model';
import { DomesticBank } from '../banks/models/domestic-bank.model';

describe('SalesContractService - Rail Freight / Wagon divisibility exception', () => {
  let service: SalesContractService;
  let mockContractModel: any;
  let mockItemModel: any;
  let mockShipmentModel: any;
  let mockDocumentModel: any;
  let mockDocumentFileModel: any;
  let mockTransportDetailModel: any;
  let mockSequelize: any;

  beforeEach(() => {
    jest.spyOn(Partner, 'findOne').mockResolvedValue({ id: 1 } as any);
    jest.spyOn(ShipmentType, 'findOne').mockResolvedValue({
      id: 1,
      code: 'FCA',
      salesContractDeliveryPlaceRequired: true,
    } as any);
    jest.spyOn(PaymentTerm, 'findOne').mockResolvedValue({ id: 1 } as any);
    jest.spyOn(Product, 'findOne').mockResolvedValue({ id: 1 } as any);
    jest.spyOn(BagType, 'findOne').mockResolvedValue({ id: 1 } as any);
    jest.spyOn(PackingType, 'findOne').mockResolvedValue({ id: 1 } as any);

    mockContractModel = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async (data: any) => ({
        id: 101,
        ...data,
      })),
    };
    mockItemModel = {
      bulkCreate: jest.fn().mockResolvedValue([]),
      findAll: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ id: 201 }),
    };
    mockShipmentModel = {
      bulkCreate: jest.fn().mockResolvedValue([]),
      findAll: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ id: 301 }),
      update: jest.fn().mockResolvedValue([1]),
    };
    mockDocumentModel = { bulkCreate: jest.fn(), findAll: jest.fn().mockResolvedValue([]) };
    mockDocumentFileModel = { findAll: jest.fn().mockResolvedValue([]) };
    mockTransportDetailModel = { bulkCreate: jest.fn(), destroy: jest.fn() };
    mockSequelize = {
      transaction: jest.fn().mockImplementation(async (cb: any) => cb({})),
      query: jest.fn().mockResolvedValue([]),
    };

    service = new SalesContractService(
      mockContractModel,
      mockItemModel,
      mockShipmentModel,
      mockDocumentModel,
      mockDocumentFileModel,
      mockTransportDetailModel,
      {} as any,
      mockSequelize,
      { ensureForSalesContract: jest.fn() } as any,
      undefined,
      undefined,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const baseDto = (mode: string, quantity: number, qtyPerCount: number, shipments: any[]) =>
    ({
      contractNumber: 'SC-RAIL-001',
      financialYear: '2026-2027',
      contractDate: '2026-11-26',
      buyerId: 1,
      sellerId: 1,
      shipmentTypeId: 1,
      paymentTermId: 1,
      originTransportMode: mode,
      destinationTransportMode: mode,
      status: 'Draft',
      items: [
        {
          productId: 1,
          bagTypeId: 1,
          packingTypeId: 1,
          quality: 'Standard',
          qtyPerCount,
          quantity,
          unitPrice: 500,
          amount: quantity * 500,
        },
      ],
      shipments,
      documents: [],
    }) as any;

  it.each([
    [90, 22, [22, 22, 22, 22, 2]],
    [500, 100, [100, 100, 100, 100, 100]],
    [415, 37, [37, 37, 37, 37, 37, 37, 37, 37, 37, 37, 37, 8]],
  ])(
    'create() allows Rail Freight / Wagon when qty=%d and qtyPerCount=%d',
    async (quantity, qtyPerCount, expectedQtys) => {
      const dto = baseDto(
        'rail',
        quantity,
        qtyPerCount,
        expectedQtys.map((q, idx) => ({
          shipmentNo: idx + 1,
          shipmentDate: '2026-11-26',
          quantity: q,
          noOfContainers: 1,
        })),
      );

      const created = await service.create(dto, { companyId: 1, userId: 1 });
      expect(created.id).toBe(101);
      expect(mockShipmentModel.bulkCreate).toHaveBeenCalledTimes(1);
      const createdShipments = mockShipmentModel.bulkCreate.mock.calls[0][0];
      expect(createdShipments.map((s: any) => s.quantity)).toEqual(expectedQtys);
    },
  );

  it('create() copies the complete linked Enquiry destination hierarchy', async () => {
    jest.spyOn(Enquiry, 'findByPk').mockResolvedValue({
      id: 'enq-uuid-1',
      partnerId: 1,
      brokerId: null,
      destinationCountry: 'India',
      destinationState: 'Maharashtra',
      destinationCity: 'Nagpur',
      destinationPlace: 'Kamptee',
      destinationZipCode: '441001',
      transportDetails: [],
    } as any);
    const dto = {
      ...baseDto('sea', 88, 22, [
        { shipmentNo: 1, shipmentDate: '2026-11-27', quantity: 88, noOfContainers: 4 },
      ]),
      enquiryId: 'enq-uuid-1',
      destinationSelectionMode: 'enquiry',
    };

    const created = await service.create(dto, { companyId: 1, userId: 1 });

    expect(created.enquiryDestination).toBe(
      'India, Maharashtra, Nagpur, Kamptee, 441001',
    );
  });

  it('create() combines a country-only Enquiry with its structured route destination', async () => {
    jest.spyOn(Enquiry, 'findByPk').mockResolvedValue({
      id: 'enq-uuid-1',
      partnerId: 1,
      brokerId: null,
      destinationCountry: 'INDIA',
      transportDetails: [
        {
          sequence: 1,
          destination: 'SODA, ASHTI, INDIA',
          destinationCountry: 'INDIA',
          destinationCity: 'ASHTI',
          destinationPlace: 'SODA',
          destinationZipCode: '440001',
        },
      ],
    } as any);
    const dto = {
      ...baseDto('sea', 88, 22, [
        { shipmentNo: 1, shipmentDate: '2026-11-27', quantity: 88, noOfContainers: 4 },
      ]),
      enquiryId: 'enq-uuid-1',
    };

    const created = await service.create(dto, { companyId: 1, userId: 1 });

    expect(created.enquiryDestination).toBe('INDIA, ASHTI, SODA, 440001');
  });

  it('findOne() returns the latest complete Enquiry destination for an older linked contract', async () => {
    const contract: any = {
      id: 101,
      enquiryId: 'enq-uuid-1',
      destinationSelectionMode: 'enquiry',
      destinationCountry: 'INDIA',
      enquiryDestination: 'INDIA',
      enquiry: {
        destinationCountry: 'INDIA',
        transportDetails: [
          {
            sequence: 1,
            destination: 'SODA, ASHTI, INDIA',
            destinationCountry: 'INDIA',
            destinationCity: 'ASHTI',
            destinationPlace: 'SODA',
            destinationZipCode: '440001',
          },
        ],
      },
      items: [],
      purchaseContracts: [],
      totalQuantity: 88,
      setDataValue(key: string, value: any) {
        this[key] = value;
      },
      toJSON() {
        return { ...this };
      },
    };
    mockContractModel.findOne.mockResolvedValue(contract);

    const loaded = await service.findOne(101, 1);

    expect(loaded.enquiryDestination).toBe('INDIA, ASHTI, SODA, 440001');
  });

  it('create() keeps legacy route place, city and ZIP while adding the Enquiry state', async () => {
    jest.spyOn(Enquiry, 'findByPk').mockResolvedValue({
      id: 'enq-uuid-1',
      partnerId: 1,
      brokerId: null,
      destinationState: 'Maharashtra',
      transportDetails: [
        {
          sequence: 1,
          destination: 'Kamptee, Nagpur, India - 441001',
        },
      ],
    } as any);
    const dto = {
      ...baseDto('sea', 88, 22, [
        { shipmentNo: 1, shipmentDate: '2026-11-27', quantity: 88, noOfContainers: 4 },
      ]),
      enquiryId: 'enq-uuid-1',
    };

    const created = await service.create(dto, { companyId: 1, userId: 1 });

    expect(created.enquiryDestination).toBe(
      'India, Maharashtra, Nagpur, Kamptee, 441001',
    );
  });

  it('create() clears the destination when the linked Enquiry has no destination fields', async () => {
    jest.spyOn(Enquiry, 'findByPk').mockResolvedValue({
      id: 'enq-uuid-1',
      partnerId: 1,
      brokerId: null,
      transportDetails: [],
    } as any);
    const dto = {
      ...baseDto('sea', 88, 22, [
        { shipmentNo: 1, shipmentDate: '2026-11-27', quantity: 88, noOfContainers: 4 },
      ]),
      enquiryId: 'enq-uuid-1',
      enquiryDestination: 'Previously entered destination',
    };

    const created = await service.create(dto, { companyId: 1, userId: 1 });

    expect(created.enquiryDestination).toBe('');
    expect(created.destinationCountry).toBe('');
    expect(created.destinationSelectionMode).toBe('enquiry');
  });

  it('create() validates Sum(Shipment Quantities) == Product Quantity and rejects 75.999 vs 76.00', async () => {
    const dto = baseDto('sea', 76, 25.333, [
      { shipmentNo: 1, shipmentDate: '2026-11-26', quantity: 25.333, noOfContainers: 1 },
      { shipmentNo: 2, shipmentDate: '2026-11-26', quantity: 25.333, noOfContainers: 1 },
      { shipmentNo: 3, shipmentDate: '2026-11-26', quantity: 25.333, noOfContainers: 1 },
    ]);

    await expect(service.create(dto, { companyId: 1, userId: 1 })).rejects.toThrow(
      BadRequestException,
    );
  });

  it.each(['sea', 'road', 'bulk', 'air'])(
    'create() preserves 3-decimal qtyPerCount (25.333) and shipment quantities ([25.333, 25.333, 25.334]) for %s mode when Sum(shipments) == 76.00',
    async (mode) => {
      const dto = baseDto(mode, 76, 25.333, [
        { shipmentNo: 1, shipmentDate: '2026-11-26', quantity: 25.333, noOfContainers: 1 },
        { shipmentNo: 2, shipmentDate: '2026-11-26', quantity: 25.333, noOfContainers: 1 },
        { shipmentNo: 3, shipmentDate: '2026-11-26', quantity: 25.334, noOfContainers: 1 },
      ]);

      await service.create(dto, { companyId: 1, userId: 1 });
      const createdItems = mockItemModel.bulkCreate.mock.calls[0][0];
      expect(createdItems[0].qtyPerCount).toBe(25.333);
      const createdShipments = mockShipmentModel.bulkCreate.mock.calls[0][0];
      expect(createdShipments.map((s: any) => s.quantity)).toEqual([25.333, 25.333, 25.334]);
    },
  );

  it('update() allows 3-decimal non-multiple items across transport modes when shipment sum matches', async () => {
    const mockExistingContract: any = {
      id: 101,
      companyId: 1,
      contractNumber: 'SC-RAIL-001',
      originTransportMode: 'rail',
      destinationTransportMode: 'rail',
      transportMode: 'sea',
      totalQuantity: 88,
      totalAmount: 44000,
      status: 'Draft',
      printOverrides: {},
      update: jest.fn().mockResolvedValue(true),
    };
    jest.spyOn(service, 'findOne').mockResolvedValue(mockExistingContract);

    await expect(
      service.update(
        101,
        {
          originTransportMode: 'sea',
          destinationTransportMode: 'sea',
          items: [
            {
              productId: 1,
              bagTypeId: 1,
              packingTypeId: 1,
              quality: 'Standard',
              qtyPerCount: 25.333,
              quantity: 76,
              unitPrice: 500,
              amount: 38000,
            },
          ],
          shipments: [
            { shipmentNo: 1, shipmentDate: '2026-11-26', quantity: 25.333, noOfContainers: 1 },
            { shipmentNo: 2, shipmentDate: '2026-11-26', quantity: 25.333, noOfContainers: 1 },
            { shipmentNo: 3, shipmentDate: '2026-11-26', quantity: 25.334, noOfContainers: 1 },
          ],
        } as any,
        { companyId: 1, userId: 1 },
      ),
    ).resolves.toBe(mockExistingContract);
  });

  it('update() rejects mismatched 3-decimal shipment sum (75.999 vs 76.00)', async () => {
    const mockExistingContract: any = {
      id: 101,
      companyId: 1,
      contractNumber: 'SC-001',
      originTransportMode: 'sea',
      destinationTransportMode: 'sea',
      transportMode: 'sea',
      totalQuantity: 76,
      totalAmount: 38000,
      status: 'Draft',
      printOverrides: {},
      update: jest.fn().mockResolvedValue(true),
    };
    jest.spyOn(service, 'findOne').mockResolvedValue(mockExistingContract);

    await expect(
      service.update(
        101,
        {
          items: [
            {
              productId: 1,
              bagTypeId: 1,
              packingTypeId: 1,
              quality: 'Standard',
              qtyPerCount: 25.333,
              quantity: 76,
              unitPrice: 500,
              amount: 38000,
            },
          ],
          shipments: [
            { shipmentNo: 1, shipmentDate: '2026-11-26', quantity: 25.333, noOfContainers: 1 },
            { shipmentNo: 2, shipmentDate: '2026-11-26', quantity: 25.333, noOfContainers: 1 },
            { shipmentNo: 3, shipmentDate: '2026-11-26', quantity: 25.333, noOfContainers: 1 },
          ],
        } as any,
        { companyId: 1, userId: 1 },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('create() emits sales-target:updated to linked enquiry creator when contract is created from enquiry', async () => {
    const mockNotificationsGateway = { emitToUser: jest.fn() };
    const serviceWithGateway = new SalesContractService(
      mockContractModel,
      mockItemModel,
      mockShipmentModel,
      mockDocumentModel,
      mockDocumentFileModel,
      mockTransportDetailModel,
      {} as any,
      mockSequelize,
      { ensureForSalesContract: jest.fn() } as any,
      mockNotificationsGateway as any,
      undefined,
    );

    jest.spyOn(Enquiry, 'findByPk').mockResolvedValue({
      id: 'enq-uuid-1',
      partnerId: 1,
      brokerId: null,
      createdBy: 10,
    } as any);

    const dto = {
      ...baseDto('sea', 88, 22, [
        { shipmentNo: 1, shipmentDate: '2026-11-27', quantity: 88, noOfContainers: 4 },
      ]),
      enquiryId: 'enq-uuid-1',
    };

    await serviceWithGateway.create(dto, { companyId: 1, userId: 1 });

    expect(mockNotificationsGateway.emitToUser).toHaveBeenCalledWith(
      1,
      'sales-target:updated',
      expect.objectContaining({ contractId: 101, action: 'contract_created' }),
    );
    expect(mockNotificationsGateway.emitToUser).toHaveBeenCalledWith(
      10,
      'sales-target:updated',
      expect.objectContaining({ contractId: 101, action: 'contract_created' }),
    );
  });

  it('create() auto-generates 5-digit exportCommercialCode starting at 00125 independently of contractNumber', async () => {
    mockSequelize.query.mockResolvedValueOnce([]);

    const dto = {
      ...baseDto('sea', 88, 22, [
        { shipmentNo: 1, shipmentDate: '2026-11-27', quantity: 88, noOfContainers: 4 },
      ]),
      contractNumber: 'AA.12627',
      exportCommercialCode: '99999', // caller attempt must be ignored
    };

    const created = await service.create(dto, { companyId: 1, userId: 1 });
    expect(created.contractNumber).toBe('AA.12627');
    expect(created.exportCommercialCode).toBe('00125');
  });

  it('create() increments exportCommercialCode sequentially per company from existing codes', async () => {
    mockSequelize.query.mockResolvedValueOnce([
      { export_commercial_code: '00125', contract_number: 'AA.12627' },
      { export_commercial_code: '00126', contract_number: 'AGPL.15012627' },
    ]);

    const dto = {
      ...baseDto('sea', 88, 22, [
        { shipmentNo: 1, shipmentDate: '2026-11-27', quantity: 88, noOfContainers: 4 },
      ]),
      contractNumber: 'SC-2026-001',
    };

    const created = await service.create(dto, { companyId: 1, userId: 1 });
    expect(created.exportCommercialCode).toBe('00127');
  });

  it('update() preserves exportCommercialCode immutability even if dto passes a new value', async () => {
    const mockExistingContract: any = {
      id: 101,
      companyId: 1,
      contractNumber: 'AA.12627',
      exportCommercialCode: '00125',
      originTransportMode: 'sea',
      destinationTransportMode: 'sea',
      transportMode: 'sea',
      totalQuantity: 88,
      totalAmount: 44000,
      status: 'Draft',
      printOverrides: {},
      update: jest.fn().mockResolvedValue(true),
    };
    jest.spyOn(service, 'findOne').mockResolvedValue(mockExistingContract);

    await service.update(
      101,
      {
        exportCommercialCode: '00999',
        remarks: 'Updated remarks',
      } as any,
      { companyId: 1, userId: 1 },
    );

    expect(mockExistingContract.update).toHaveBeenCalledTimes(1);
    const updateArg = mockExistingContract.update.mock.calls[0][0];
    expect(updateArg.exportCommercialCode).toBeUndefined();
    expect(updateArg.remarks).toBe('Updated remarks');
  });

  describe('ID-based Seller -> Company -> Domestic Bank validation', () => {
    it('create() stores domesticBankId when bank.companyId matches seller.linkedCompanyId', async () => {
      jest.spyOn(Partner, 'findOne').mockResolvedValue({
        id: 431,
        entityName: 'AGRICOM IMPEX',
        linkedCompanyId: 2,
      } as any);
      jest.spyOn(DomesticBank, 'findOne').mockResolvedValue({
        id: 6,
        companyId: 2,
        bankName: 'DBS BANK INDIA LTD',
        accountNumber: '123456',
        swiftCode: 'DBSSINBBXXX',
        bankAddress: 'Nagpur',
        currency: 'INR',
        status: 'Active',
      } as any);

      const dto = {
        ...baseDto('sea', 88, 22, [
          { shipmentNo: 1, shipmentDate: '2026-11-27', quantity: 88, noOfContainers: 4 },
        ]),
        sellerId: 431,
        domesticBankId: 6,
        bankDetails: { selectedDomesticBankId: 6, bankName: 'DBS BANK INDIA LTD' },
      };

      const created = await service.create(dto, { companyId: 1, userId: 1 });
      expect(created.domesticBankId).toBe(6);
      expect(created.bankDetails?.selectedDomesticBankId).toBe(6);
    });

    it('create() rejects domesticBankId belonging to another company', async () => {
      jest.spyOn(Partner, 'findOne').mockResolvedValue({
        id: 431,
        entityName: 'AGRICOM IMPEX',
        linkedCompanyId: 2,
      } as any);
      jest.spyOn(DomesticBank, 'findOne').mockResolvedValue({
        id: 4,
        companyId: 1,
        bankName: 'DBS BANK INDIA LIMITED',
        status: 'Active',
      } as any);

      const dto = {
        ...baseDto('sea', 88, 22, [
          { shipmentNo: 1, shipmentDate: '2026-11-27', quantity: 88, noOfContainers: 4 },
        ]),
        sellerId: 431,
        domesticBankId: 4,
      };

      await expect(service.create(dto, { companyId: 1, userId: 1 })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('create() rejects inactive domestic bank', async () => {
      jest.spyOn(Partner, 'findOne').mockResolvedValue({
        id: 431,
        entityName: 'AGRICOM IMPEX',
        linkedCompanyId: 2,
      } as any);
      jest.spyOn(DomesticBank, 'findOne').mockResolvedValue({
        id: 6,
        companyId: 2,
        bankName: 'DBS BANK INDIA LTD',
        status: 'Inactive',
      } as any);

      const dto = {
        ...baseDto('sea', 88, 22, [
          { shipmentNo: 1, shipmentDate: '2026-11-27', quantity: 88, noOfContainers: 4 },
        ]),
        sellerId: 431,
        domesticBankId: 6,
      };

      await expect(service.create(dto, { companyId: 1, userId: 1 })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('update() rejects changing seller when existing domesticBankId belongs to old seller company', async () => {
      const mockExistingContract: any = {
        id: 101,
        companyId: 1,
        sellerId: 431,
        domesticBankId: 6,
        contractNumber: 'AA.12627',
        totalQuantity: 88,
        totalAmount: 44000,
        status: 'Draft',
        printOverrides: {},
        update: jest.fn().mockResolvedValue(true),
      };
      jest.spyOn(service, 'findOne').mockResolvedValue(mockExistingContract);
      jest.spyOn(Partner, 'findOne').mockResolvedValue({
        id: 4590,
        entityName: 'AGRICOM IMPEX PVT LTD',
        linkedCompanyId: 1,
      } as any);
      jest.spyOn(DomesticBank, 'findOne').mockResolvedValue({
        id: 6,
        companyId: 2,
        bankName: 'DBS BANK INDIA LTD',
        status: 'Active',
      } as any);

      await expect(
        service.update(
          101,
          { sellerId: 4590 } as any,
          { companyId: 1, userId: 1 },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('update() allows clearing domesticBankId to null when seller changes', async () => {
      const mockExistingContract: any = {
        id: 101,
        companyId: 1,
        sellerId: 431,
        domesticBankId: 6,
        contractNumber: 'AA.12627',
        totalQuantity: 88,
        totalAmount: 44000,
        status: 'Draft',
        printOverrides: {},
        update: jest.fn().mockResolvedValue(true),
      };
      jest.spyOn(service, 'findOne').mockResolvedValue(mockExistingContract);
      jest.spyOn(Partner, 'findOne').mockResolvedValue({
        id: 4590,
        entityName: 'AGRICOM IMPEX PVT LTD',
        linkedCompanyId: 1,
      } as any);

      await service.update(
        101,
        { sellerId: 4590, domesticBankId: null, bankDetails: null } as any,
        { companyId: 1, userId: 1 },
      );

      expect(mockExistingContract.update).toHaveBeenCalledWith(
        expect.objectContaining({ sellerId: 4590, domesticBankId: null, bankDetails: null }),
        expect.anything(),
      );
    });
  });
});
