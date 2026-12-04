import { Op } from 'sequelize';
import { EnquiriesService } from './enquiries.service';
import { WhatsAppTemplates } from '../notifications/whatsapp/whatsapp.templates';

describe('EnquiriesService.findOne sales-contract prefill', () => {
  const makeService = (transportDetails: any[]) => {
    const enquiry: any = {
      id: 'enquiry-id',
      partner: null,
      partnerId: 42,
      transportDetails,
      setDataValue(key: string, value: any) {
        (this as any)[key] = value;
      },
    };
    const enquiryModel = {
      findOne: jest.fn().mockResolvedValue(enquiry),
    };
    const sequelize = {
      models: {
        SalesContract: {
          findOne: jest.fn().mockResolvedValue(null),
        },
      },
    };
    const service = new EnquiriesService(
      enquiryModel as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      sequelize as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

    return { service, enquiry };
  };

  it('includes the single transport route destination in the prefill response', async () => {
    const { service, enquiry } = makeService([
      { sequence: 1, destination: 'SURABAYA, INDONESIA' },
    ]);

    const result = await service.findOne('enquiry-id');

    expect(result.enquiryDestination).toBe('SURABAYA, INDONESIA');
    expect(enquiry.enquiryDestination).toBe('SURABAYA, INDONESIA');
  });

  it('uses the lowest-sequence route as the default destination', async () => {
    const { service, enquiry } = makeService([
      { sequence: 2, destination: 'JAKARTA, INDONESIA' },
      { sequence: 1, destination: 'SURABAYA, INDONESIA' },
    ]);

    const result = await service.findOne('enquiry-id');

    expect(result.enquiryDestination).toBe('SURABAYA, INDONESIA');
    expect(enquiry.transportDetails[0].destination).toBe('SURABAYA, INDONESIA');
  });
});

describe('EnquiriesService.update linked Sales Contract destinations', () => {
  const makeService = (initialEnquiry: Record<string, any>) => {
    let enquiry: any;
    const transportDetailModel = {
      destroy: jest.fn().mockResolvedValue(0),
      bulkCreate: jest.fn(async (details: any[]) => {
        enquiry.transportDetails = details;
        return details;
      }),
      findAll: jest.fn(async () => enquiry.transportDetails || []),
    };
    enquiry = {
      ...initialEnquiry,
      toJSON: () => ({
        ...enquiry,
        transportDetails: (enquiry.transportDetails || []).map((detail: any) => ({
          ...detail,
        })),
      }),
      update: jest.fn(async (values: Record<string, any>) => {
        Object.assign(enquiry, values);
        return enquiry;
      }),
      reload: jest.fn(async () => enquiry),
    };
    const salesContractModel = {
      findOne: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockResolvedValue([2]),
    };
    const activityService = {
      logPriceChange: jest.fn().mockResolvedValue(undefined),
      createActivity: jest.fn().mockResolvedValue(undefined),
    };
    const logisticsService = {
      syncLogisticsRoutesForEnquiry: jest.fn().mockResolvedValue([]),
    };
    const sequelize = {
      models: { SalesContract: salesContractModel },
      transaction: jest.fn(async (callback: (transaction: object) => unknown) =>
        callback({ id: 'transaction' }),
      ),
    };
    const service = new EnquiriesService(
      {} as any,
      transportDetailModel as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      sequelize as any,
      {} as any,
      {} as any,
      { server: { emit: jest.fn() } } as any,
      {} as any,
      {} as any,
      {} as any,
      activityService as any,
      logisticsService as any,
    );

    jest.spyOn(service, 'findOne').mockResolvedValue(enquiry);
    jest
      .spyOn(service as any, 'validateCommercials')
      .mockImplementation(() => undefined);
    jest
      .spyOn(service, 'notifyTransportTeam')
      .mockResolvedValue(undefined);

    return { service, enquiry, salesContractModel };
  };

  it('returns structured route fields for Sales Contract destination prefill', async () => {
    const { service } = makeService({
      id: 'enquiry-id',
      transportDetails: [
        {
          sequence: 1,
          origin: 'Mumbai',
          incoterm: 'FCA',
          destination: 'SODA, ASHTI, INDIA',
          destinationCountry: 'INDIA',
          destinationCity: 'ASHTI',
          destinationPlace: 'SODA',
          destinationZipCode: '440001',
        },
      ],
    });

    const routes = await service.getTransportDetails('enquiry-id', 7);

    expect(routes[0]).toMatchObject({
      destinationCountry: 'INDIA',
      destinationCity: 'ASHTI',
      destinationPlace: 'SODA',
      destinationZipCode: '440001',
    });
  });

  it('updates every linked contract to the latest structured Enquiry destination', async () => {
    const { service, salesContractModel } = makeService({
      id: 'enquiry-id',
      status: 'NEW',
      destinationCountry: 'India',
      destinationState: 'Maharashtra',
      destinationCity: 'Nagpur',
      destinationPlace: 'Kamptee',
      destinationZipCode: '441001',
      transportDetails: [],
    });

    await service.update(
      'enquiry-id',
      {
        destinationCity: 'Pune',
        destinationPlace: 'Chakan',
        destinationZipCode: '410501',
      } as any,
      { companyId: 7, userId: 12 },
    );

    expect(salesContractModel.update).toHaveBeenCalledWith(
      expect.objectContaining({
        destinationSelectionMode: 'enquiry',
        enquiryDestination: 'India, Maharashtra, Pune, Chakan, 410501',
        destinationCountry: 'India',
        updatedBy: 12,
      }),
      expect.objectContaining({
        where: { enquiryId: 'enquiry-id', companyId: 7 },
        transaction: { id: 'transaction' },
      }),
    );
  });

  it('clears a destination component in linked contracts when the Enquiry component is cleared', async () => {
    const { service, salesContractModel } = makeService({
      id: 'enquiry-id',
      status: 'NEW',
      destinationCountry: 'India',
      destinationState: 'Maharashtra',
      destinationCity: 'Nagpur',
      destinationPlace: 'Kamptee',
      destinationZipCode: '441001',
      transportDetails: [
        {
          sequence: 1,
          destination: 'KAMPTEE, NAGPUR, INDIA - 441001',
          destinationCountry: 'India',
          destinationCity: 'Nagpur',
          destinationPlace: 'Kamptee',
          destinationZipCode: '441001',
        },
      ],
    });

    await service.update(
      'enquiry-id',
      { destinationCity: '' } as any,
      { companyId: 7, userId: 12 },
    );

    expect(salesContractModel.update).toHaveBeenCalledWith(
      expect.objectContaining({
        enquiryDestination: 'India, Maharashtra, Kamptee, 441001',
      }),
      expect.any(Object),
    );
  });

  it('uses the changed primary transport route when that route is the Enquiry destination source', async () => {
    const { service, salesContractModel } = makeService({
      id: 'enquiry-id',
      status: 'NEW',
      destinationCountry: 'India',
      destinationState: 'Maharashtra',
      destinationCity: 'Nagpur',
      destinationPlace: 'Kamptee',
      destinationZipCode: '441001',
      transportDetails: [
        {
          sequence: 1,
          origin: 'Mumbai',
          incoterm: 'FCA',
          destination: 'Kamptee, Nagpur, India - 441001',
          destinationCountry: 'India',
          destinationCity: 'Nagpur',
          destinationPlace: 'Kamptee',
          destinationZipCode: '441001',
        },
      ],
    });

    await service.update(
      'enquiry-id',
      {
        transportDetails: [
          {
            sequence: 1,
            origin: 'Mumbai',
            incoterm: 'FCA',
            destination: 'Chakan, Pune, India - 410501',
            destinationCountry: 'India',
            destinationCity: 'Pune',
            destinationPlace: 'Chakan',
            destinationZipCode: '410501',
          },
        ],
      } as any,
      { companyId: 7, userId: 12 },
    );

    expect(salesContractModel.update).toHaveBeenCalledWith(
      expect.objectContaining({
        enquiryDestination: 'India, Maharashtra, Pune, Chakan, 410501',
      }),
      expect.any(Object),
    );
  });

  it('synchronizes contracts when Transport Details are updated through their dedicated endpoint', async () => {
    const { service, salesContractModel } = makeService({
      id: 'enquiry-id',
      status: 'NEW',
      destinationCountry: 'India',
      destinationState: 'Maharashtra',
      destinationCity: 'Nagpur',
      destinationPlace: 'Kamptee',
      destinationZipCode: '441001',
      transportDetails: [],
    });

    await service.updateTransportDetails('enquiry-id', 7, [
      {
        sequence: 1,
        origin: 'Mumbai',
        incoterm: 'FCA',
        destination: 'Chakan, Pune, India - 410501',
        destinationCountry: 'India',
        destinationCity: 'Pune',
        destinationPlace: 'Chakan',
        destinationZipCode: '410501',
      },
    ]);

    expect(salesContractModel.update).toHaveBeenCalledWith(
      expect.objectContaining({
        enquiryDestination: 'India, Maharashtra, Pune, Chakan, 410501',
      }),
      expect.objectContaining({
        where: { enquiryId: 'enquiry-id', companyId: 7 },
      }),
    );
  });

  it('does not resynchronize linked contracts when an unrelated Enquiry field changes', async () => {
    const { service, salesContractModel } = makeService({
      id: 'enquiry-id',
      status: 'NEW',
      destinationCountry: 'India',
      destinationState: 'Maharashtra',
      destinationCity: 'Nagpur',
      destinationPlace: 'Kamptee',
      destinationZipCode: '441001',
      transportDetails: [],
    });

    await service.update(
      'enquiry-id',
      { note: 'Updated note' } as any,
      { companyId: 7, userId: 12 },
    );

    expect(salesContractModel.update).not.toHaveBeenCalled();
  });
});

describe('EnquiriesService.findAll contract filters', () => {
  const makeService = (rowOverrides: Record<string, any> = {}) => {
    const row = {
      id: 'enquiry-id',
      status: 'CONFIRMED',
      createdAt: new Date(),
      get: jest.fn().mockReturnValue(42),
      ...rowOverrides,
    };
    const enquiryModel = {
      findAndCountAll: jest.fn().mockResolvedValue({ rows: [row], count: 1 }),
    };
    const service = new EnquiriesService(
      enquiryModel as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      { syncLogisticsRoutesForEnquiry: jest.fn().mockResolvedValue([]) } as any,
    );

    return { service, enquiryModel };
  };

  describe('enquiry aging', () => {
    const now = new Date('2026-11-19T12:00:00.000Z').getTime();

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('marks an active enquiry overdue at exactly 15 elapsed days', async () => {
      jest.spyOn(Date, 'now').mockReturnValue(now);
      const { service } = makeService({
        createdAt: new Date(now - 15 * 24 * 60 * 60 * 1000),
      });

      const result = await service.findAll({} as any);

      expect(result.data[0].isOverdue).toBe(true);
    });

    it('does not mark enquiries overdue before 15 complete days', async () => {
      jest.spyOn(Date, 'now').mockReturnValue(now);
      const { service } = makeService({
        createdAt: new Date(now - (15 * 24 * 60 * 60 * 1000 - 1)),
      });

      const result = await service.findAll({} as any);

      expect(result.data[0].isOverdue).toBe(false);
    });

    it.each(['CLOSED', 'CANCELLED'])(
      'does not mark %s enquiries overdue',
      async (status) => {
        jest.spyOn(Date, 'now').mockReturnValue(now);
        const { service } = makeService({
          status,
          createdAt: new Date(now - 15 * 24 * 60 * 60 * 1000),
        });

        const result = await service.findAll({} as any);

        expect(result.data[0].isOverdue).toBe(false);
      },
    );
  });

  it.each(['CONFIRMED', 'CLOSED'])(
    'returns %s history without contract-based filtering',
    async (status) => {
      const { service, enquiryModel } = makeService();

      await service.findAll({ status, companyId: 7 } as any);

      const options = enquiryModel.findAndCountAll.mock.calls[0][0];
      expect(options.where.status).toBe(status);
      expect(options.where.id).toBeUndefined();
    },
  );

  it('filters the Sales Contract queue using the Sales Contract relationship', async () => {
    const { service, enquiryModel } = makeService();

    await service.findAll({
      status: 'CONFIRMED',
      withoutSalesContract: true,
      companyId: 7,
    } as any);

    const options = enquiryModel.findAndCountAll.mock.calls[0][0];
    expect(options.where.status).toBe('CONFIRMED');
    expect(options.where.id[Op.notIn].val).toContain('sales_contracts');
    expect(options.where.id[Op.notIn].val).not.toContain('purchase_contracts');
  });

  it('filters the Purchase Contract queue to linked Sales Contracts without a Purchase Contract', async () => {
    const { service, enquiryModel } = makeService();

    const result = await service.findAll({
      status: 'CONFIRMED',
      withoutPurchaseContract: true,
      companyId: 7,
    } as any);

    const options = enquiryModel.findAndCountAll.mock.calls[0][0];
    const conditions = options.where.id[Op.and];
    expect(options.where.status).toBe('CONFIRMED');
    expect(conditions.some((condition: any) => condition[Op.in]?.val.includes('sales_contracts'))).toBe(true);
    expect(conditions.some((condition: any) => condition[Op.notIn]?.val.includes('purchase_contracts'))).toBe(true);
    expect(options.attributes.include[0][0].val).toContain('sales_contracts');
    expect(result.data[0].salesContractId).toBe(42);
  });

  describe('Offer field validation', () => {
    it('validates integer offer amounts correctly', () => {
      const { service } = makeService();
      // Valid integers
      expect(() =>
        (service as any).validateCommercials({
          offerAmount: 10,
          bidCurrency: 'USD',
        }),
      ).not.toThrow();

      expect(() =>
        (service as any).validateCommercials({
          offerAmount: 150,
          bidCurrency: 'USD',
        }),
      ).not.toThrow();

      expect(() =>
        (service as any).validateCommercials({
          offerAmount: 0,
          bidCurrency: 'USD',
        }),
      ).not.toThrow();
    });

    it('rejects decimal values for offerAmount', () => {
      const { service } = makeService();
      expect(() =>
        (service as any).validateCommercials({
          offerAmount: 23.5,
          bidCurrency: 'USD',
        }),
      ).toThrow('Offer must be a whole number (integer) without decimals');
    });

    it('rejects negative values for offerAmount', () => {
      const { service } = makeService();
      expect(() =>
        (service as any).validateCommercials({
          offerAmount: -20,
          bidCurrency: 'USD',
        }),
      ).toThrow();
    });

    it('requires bidCurrency when offerAmount is provided', () => {
      const { service } = makeService();
      expect(() =>
        (service as any).validateCommercials({
          offerAmount: 50,
        }),
      ).toThrow('Currency is required when Offer is entered');
    });
  });

  describe('WhatsAppTemplates Annual Sales (Turnover)', () => {
    it('shows Place of Loading and Incoterm from Transport Details', () => {
      const msg = WhatsAppTemplates.enquiryCreated({
        enquiryNo: 'ENQ-000046',
        customerName: 'ETS BENCHAIB SA',
        transportDetails: [{
          sequence: 1,
          origin: 'Sadas',
          incoterm: 'FCA',
          destination: 'wardha',
        }],
      });

      expect(msg).toContain('*Place of Loading:* SADAS');
      expect(msg).toContain('*Incoterm:* FCA');
      expect(msg).toContain('*Destination:* WARDHA');
      expect(msg).not.toContain('*Origin:*');
    });

    it('uppercases all dynamic WhatsApp enquiry values', () => {
      const msg = WhatsAppTemplates.enquiryCreated({
        enquiryNo: 'ENQ-000046',
        customerName: 'ETS BENCHAIB SA',
        partnerAnnualTurnover: 23200000,
        product: 'black millet',
        purity: '99%',
        quantity: 23,
        quantityUnit: 'MT',
        packingType: '10 kg',
        placeOfLoading: 'ashti',
        incoterm: 'cnf',
        destination: 'mer aman dsfsf',
        shipmentType: 'vessel',
        note: 'sazdassdasda',
        createdByName: 'System',
      });

      expect(msg).toContain('*Customer:* ETS BENCHAIB SA');
      expect(msg).toContain('*Product:* BLACK MILLET');
      expect(msg).toContain('*Place of Loading:* ASHTI');
      expect(msg).toContain('*Incoterm:* CNF');
      expect(msg).toContain('*Destination:* MER AMAN DSFSF');
      expect(msg).toContain('*Shipment Type:* VESSEL');
      expect(msg).toContain('*Note:* SAZDASSDASDA');
      expect(msg).toContain('*Created By:* SYSTEM');
    });

    it('converts Annual Sales into Indian financial units with up to 2 decimal places and trailing zeros removed', () => {
      const msg1 = WhatsAppTemplates.enquiryCreated({
        enquiryNo: 'ENQ-001',
        customerName: 'ALBERT E JAMES & SON LTD',
        partnerAnnualTurnover: 1449529797.32,
        product: 'BLACK MILLET',
      });
      expect(msg1).toContain('*Customer:* ALBERT E JAMES & SON LTD');
      expect(msg1).toContain('*Annual Sales (Turnover):* 145 CR');
      expect(msg1).toContain('*Product:* BLACK MILLET');

      const msg2 = WhatsAppTemplates.enquiryCreated({
        enquiryNo: 'ENQ-002',
        partnerAnnualTurnover: 134567890,
      });
      expect(msg2).toContain('*Annual Sales (Turnover):* 13.46 CR');

      const msg3 = WhatsAppTemplates.enquiryCreated({
        enquiryNo: 'ENQ-003',
        partnerAnnualTurnover: 9500000,
      });
      expect(msg3).toContain('*Annual Sales (Turnover):* 95 LAKH');

      const msg4 = WhatsAppTemplates.enquiryCreated({
        enquiryNo: 'ENQ-004',
        partnerAnnualTurnover: 12500,
      });
      expect(msg4).toContain('*Annual Sales (Turnover):* 12.5 K');
    });

    it('shows N/A when turnover is null or undefined', () => {
      const msg = WhatsAppTemplates.enquiryCreated({
        enquiryNo: 'ENQ-002',
        customerName: 'ALBERT E JAMES & SON LTD',
        partnerAnnualTurnover: null,
        product: 'BLACK MILLET',
      });
      expect(msg).toContain('*Annual Sales (Turnover):* N/A');
    });

    it('includes updated Annual Sales (Turnover) in enquiryUpdated message when changed', () => {
      const msg = WhatsAppTemplates.enquiryUpdated({
        oldEnquiry: {
          partnerAnnualTurnover: 5303520,
        },
        newEnquiry: {
          enquiryNo: 'ENQ-001',
          partnerAnnualTurnover: 10000000,
        },
      });
      expect(msg).toContain('*Annual Sales (Turnover):* 1 CR');
    });
  });
});
