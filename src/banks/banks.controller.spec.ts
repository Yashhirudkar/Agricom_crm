/// <reference types="jest" />

import { DomesticBanksController } from './banks.controller';
import { BanksService } from './banks.service';

describe('DomesticBanksController & BanksService (ID-based company filter)', () => {
  it('GET /domestic-banks returns empty rows when company_id is omitted', async () => {
    const mockService = {
      findAllDomestic: jest.fn(),
    } as unknown as BanksService;

    const controller = new DomesticBanksController(mockService);
    const result = await controller.findActiveByCompany({});

    expect(result).toEqual({ rows: [], count: 0 });
    expect(mockService.findAllDomestic).not.toHaveBeenCalled();
  });

  it('GET /domestic-banks?company_id=2 queries active domestic banks for companyId=2', async () => {
    const expected = {
      rows: [
        { id: 5, companyId: 2, bankName: 'ICICI BANK LTD', accountNumber: '624205012998', status: 'Active' },
        { id: 6, companyId: 2, bankName: 'DBS BANK INDIA LTD', accountNumber: '000887121000025878', status: 'Active' },
      ],
      count: 2,
    };
    const mockService = {
      findAllDomestic: jest.fn().mockResolvedValue(expected),
    } as unknown as BanksService;

    const controller = new DomesticBanksController(mockService);
    const result = await controller.findActiveByCompany({ company_id: '2' });

    expect(mockService.findAllDomestic).toHaveBeenCalledWith({
      company_id: '2',
      companyId: '2',
      status: 'Active',
    });
    expect(result).toEqual(expected);
  });

  it('BanksService.findAllDomestic filters by numeric company_id and status', async () => {
    const findAndCountAll = jest.fn().mockResolvedValue({
      rows: [
        {
          toJSON: () => ({
            id: 6,
            companyId: 2,
            bankName: 'DBS BANK INDIA LTD',
            accountNumber: '000887121000025878',
            status: 'Active',
            nostroAccounts: [],
            currencyAccounts: [],
          }),
        },
      ],
      count: 1,
    });

    const service = new BanksService(
      { findAndCountAll } as any,
      {} as any,
      {} as any,
      {} as any,
    );

    const res = await service.findAllDomestic({ company_id: '2', status: 'Active' });
    expect(findAndCountAll).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { companyId: 2, status: 'Active' },
      }),
    );
    expect(res.count).toBe(1);
    expect(res.rows[0].id).toBe(6);
    expect(res.rows[0].accountNumber).toBe('000887121000025878');
  });
});
