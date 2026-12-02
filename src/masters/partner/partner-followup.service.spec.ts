import { PartnerFollowUpService } from './partner-followup.service';

describe('PartnerFollowUpService enquiry freight forwarding', () => {
  const makeService = () => {
    const transaction = { id: 'tx-1' };
    const createdFollowUp = {
      id: 99,
      workspaceId: 1,
      createdBy: 7,
    };
    const partnerFollowUpModel = {
      update: jest.fn().mockResolvedValue([0]),
      create: jest.fn().mockResolvedValue(createdFollowUp),
      findOne: jest.fn(),
    };
    const sequelize = {
      transaction: jest.fn((cb: any) => cb(transaction)),
      models: {},
    };
    const followUpNotificationService = {
      checkAndSendUserReminders: jest.fn().mockResolvedValue(undefined),
      deleteNotificationForFollowUp: jest.fn().mockResolvedValue(undefined),
    };
    const businessTransactionService = {
      syncEnquiryStatus: jest.fn().mockResolvedValue(undefined),
    };
    const eventEmitter = {
      emit: jest.fn(),
    };

    const service = new PartnerFollowUpService(
      partnerFollowUpModel as any,
      {} as any,
      sequelize as any,
      followUpNotificationService as any,
      businessTransactionService as any,
      eventEmitter as any,
    );

    return {
      service,
      partnerFollowUpModel,
      businessTransactionService,
    };
  };

  it('forwards freight details to syncEnquiryStatus without persisting them on partner_followups', async () => {
    const { service, partnerFollowUpModel, businessTransactionService } =
      makeService();

    await service.create(
      {
        partnerId: 12,
        enquiryId: 'enq-uuid-1',
        entityType: 'enquiry',
        followupDate: '2026-12-02T10:00:00.000Z',
        communicationType: 'Call',
        status: 'Confirmed',
        ourResponse: 'Confirmed — Freight: CNY 12,500, 8 Trucks',
        freightAmount: 12500,
        freightCurrency: 'CNY',
        truckCount: 8,
      },
      { userId: 7, companyId: 1, name: 'Test User' },
    );

    const createPayload = partnerFollowUpModel.create.mock.calls[0][0];
    expect(createPayload).not.toHaveProperty('freightAmount');
    expect(createPayload).not.toHaveProperty('freightCurrency');
    expect(createPayload).not.toHaveProperty('truckCount');

    expect(businessTransactionService.syncEnquiryStatus).toHaveBeenCalledWith(
      'enq-uuid-1',
      'Confirmed',
      7,
      expect.objectContaining({
        freightAmount: 12500,
        freightCurrency: 'CNY',
        truckCount: 8,
      }),
    );
  });

  it('forwards freight details on update as well', async () => {
    const { service, partnerFollowUpModel, businessTransactionService } =
      makeService();
    const existingFollowUp = {
      id: 99,
      workspaceId: 1,
      createdBy: 7,
      update: jest.fn().mockResolvedValue(undefined),
    };
    partnerFollowUpModel.findOne.mockResolvedValue(existingFollowUp);

    await service.update(
      99,
      {
        enquiryId: 'enq-uuid-1',
        entityType: 'enquiry',
        status: 'Confirmed',
        freightAmount: 8700,
        freightCurrency: 'USD',
        containerCount: 18,
      },
      { userId: 7, companyId: 1 },
    );

    const updatePayload = existingFollowUp.update.mock.calls[0][0];
    expect(updatePayload).not.toHaveProperty('freightAmount');
    expect(updatePayload).not.toHaveProperty('containerCount');

    expect(businessTransactionService.syncEnquiryStatus).toHaveBeenCalledWith(
      'enq-uuid-1',
      'Confirmed',
      7,
      expect.objectContaining({
        freightAmount: 8700,
        freightCurrency: 'USD',
        containerCount: 18,
      }),
    );
  });
});
