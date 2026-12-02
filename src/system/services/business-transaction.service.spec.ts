import { BusinessTransaction } from '../models/business-transaction.model';
import { BusinessTransactionService } from './business-transaction.service';

describe('BusinessTransactionService enquiry allocation', () => {
  const transaction = { LOCK: { UPDATE: 'UPDATE' } } as any;

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('does not allocate a reference for an unconfirmed enquiry', async () => {
    const enquiry = {
      get: () => ({ status: 'NEW', companyId: 7, businessTransactionId: null }),
    };
    const sequelize = {
      models: {
        Enquiry: { findByPk: jest.fn().mockResolvedValue(enquiry) },
      },
      transaction: jest.fn(),
    };
    const service = new BusinessTransactionService(sequelize as any);

    await expect(
      service.ensureForEnquiry('enquiry-1', 3, transaction),
    ).rejects.toThrow('CONFIRMED Enquiry');
    expect(sequelize.transaction).not.toHaveBeenCalled();
  });

  it('allocates once and reuses the immutable reference on repeat confirmation', async () => {
    let businessTransactionId: number | null = null;
    const enquiry = {
      get: () => ({
        status: 'CONFIRMED',
        companyId: 7,
        businessTransactionId,
      }),
      update: jest.fn(async (values: { businessTransactionId: number }) => {
        businessTransactionId = values.businessTransactionId;
      }),
    };
    const model = () => ({
      findAll: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue([0]),
    });
    const models = {
      Enquiry: { findByPk: jest.fn().mockResolvedValue(enquiry) },
      SalesContract: model(),
      Logistics: model(),
      Quotation: model(),
      FreightQuote: model(),
      SalesContractShipment: model(),
      PurchaseContract: model(),
    };
    const sequelize = {
      models,
      query: jest.fn().mockResolvedValue([{ last_value: 1 }]),
      transaction: jest.fn(),
    };
    const created = { id: 101, businessReference: 'REF-000001' };
    const originTransaction = {
      isNewRecord: true,
      id: 101,
    };
    const findOrBuild = jest
      .spyOn(BusinessTransaction, 'findOrBuild')
      .mockResolvedValue([originTransaction as any, true]);
    const findByPk = jest
      .spyOn(BusinessTransaction, 'findByPk')
      .mockResolvedValue(created as any);
    const create = jest
      .spyOn(BusinessTransaction, 'create')
      .mockResolvedValue(created as any);
    const service = new BusinessTransactionService(sequelize as any);

    const first = await service.ensureForEnquiry('enquiry-1', 3, transaction);
    const second = await service.ensureForEnquiry('enquiry-1', 3, transaction);

    expect(first.businessReference).toBe('REF-000001');
    expect(second.businessReference).toBe('REF-000001');
    expect(create).toHaveBeenCalledTimes(1);
    expect(findOrBuild).toHaveBeenCalledTimes(1);
    expect(findByPk).toHaveBeenCalledTimes(1);
    expect(sequelize.query).toHaveBeenCalledTimes(1);
    expect(enquiry.update).toHaveBeenCalledWith(
      { businessTransactionId: 101 },
      { transaction },
    );
  });
});

describe('BusinessTransactionService.syncEnquiryStatus freight details', () => {
  const transaction = { LOCK: { UPDATE: 'UPDATE' } } as any;

  it.each([
    {
      shipmentType: 'FCL',
      bidCurrency: 'USD',
      input: {
        freightAmount: 8700,
        freightCurrency: 'EUR',
        containerCount: 18,
        truckCount: 99,
      },
      expected: {
        freightAmount: 8700,
        freightCurrency: 'USD',
        containerCount: 18,
        truckCount: null,
        wagonCount: null,
        vesselCount: null,
      },
    },
    {
      shipmentType: 'TRUCK',
      bidCurrency: 'CNY',
      input: {
        freightAmount: 12500,
        truckCount: 8,
      },
      expected: {
        freightAmount: 12500,
        freightCurrency: 'CNY',
        containerCount: null,
        truckCount: 8,
        wagonCount: null,
        vesselCount: null,
      },
    },
    {
      shipmentType: 'WAGON',
      bidCurrency: 'EUR',
      input: {
        freightAmount: 3450,
        wagonCount: 22,
      },
      expected: {
        freightAmount: 3450,
        freightCurrency: 'EUR',
        containerCount: null,
        truckCount: null,
        wagonCount: 22,
        vesselCount: null,
      },
    },
    {
      shipmentType: 'TRUCK_WAGON',
      bidCurrency: 'CNY',
      input: {
        freightAmount: 15000,
        truckCount: 5,
        wagonCount: 12,
      },
      expected: {
        freightAmount: 15000,
        freightCurrency: 'CNY',
        containerCount: null,
        truckCount: 5,
        wagonCount: 12,
        vesselCount: null,
      },
    },
    {
      shipmentType: 'VESSEL',
      bidCurrency: 'USD',
      input: {
        freightAmount: 45000,
        vesselCount: 1,
      },
      expected: {
        freightAmount: 45000,
        freightCurrency: 'USD',
        containerCount: null,
        truckCount: null,
        wagonCount: null,
        vesselCount: 1,
      },
    },
  ])(
    'stores freight details and $shipmentType unit count(s) on CONFIRMED enquiry',
    async ({ shipmentType, bidCurrency, input, expected }) => {
      const enquiry = {
        get: () => ({
          status: 'PENDING',
          companyId: 1,
          shipmentType,
          bidCurrency,
        }),
        update: jest.fn().mockResolvedValue(undefined),
      };
      const sequelize = {
        models: {
          Enquiry: { findByPk: jest.fn().mockResolvedValue(enquiry) },
        },
        transaction: jest.fn((cb: any) => cb(transaction)),
      };
      const service = new BusinessTransactionService(sequelize as any);
      jest
        .spyOn(service, 'ensureForEnquiry')
        .mockResolvedValue({ id: 1, businessReference: 'REF-000001' } as any);

      await service.syncEnquiryStatus('enq-1', 'Confirmed', 7, input);

      expect(enquiry.update).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'CONFIRMED',
          closureReason: null,
          closureRemark: null,
          closedBy: null,
          closedAt: null,
          freightConfirmationViewed: false,
          ...expected,
        }),
        { transaction },
      );
    },
  );

  it('does not overwrite freight fields when Confirmed follow-up omits them', async () => {
    const enquiry = {
      get: () => ({
        status: 'PENDING',
        companyId: 1,
        shipmentType: 'TRUCK',
        bidCurrency: 'CNY',
      }),
      update: jest.fn().mockResolvedValue(undefined),
    };
    const sequelize = {
      models: {
        Enquiry: { findByPk: jest.fn().mockResolvedValue(enquiry) },
      },
      transaction: jest.fn((cb: any) => cb(transaction)),
    };
    const service = new BusinessTransactionService(sequelize as any);
    jest
      .spyOn(service, 'ensureForEnquiry')
      .mockResolvedValue({ id: 1, businessReference: 'REF-000001' } as any);

    await service.syncEnquiryStatus('enq-1', 'Confirmed', 7, {});

    const payload = enquiry.update.mock.calls[0][0];
    expect(payload.status).toBe('CONFIRMED');
    expect(payload).not.toHaveProperty('freightAmount');
    expect(payload).not.toHaveProperty('freightCurrency');
    expect(payload).not.toHaveProperty('truckCount');
  });
});
