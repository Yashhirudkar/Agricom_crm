import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import { PackingListsController } from './packing-lists.controller';
import { ANY_PERMISSIONS_KEY } from '../rbac/decorators/require-any-permission.decorator';

describe('PackingListsController', () => {
  let controller: PackingListsController;
  let mockService: any;

  const mockReq = {
    user: { id: 10, companyId: 2 },
    activeCompanyId: 2,
  };

  beforeEach(() => {
    mockService = {
      initFromShipment: jest.fn().mockResolvedValue({ packingListNumber: 'PL-030-SC1' }),
      initFromStuffingGroup: jest.fn().mockResolvedValue({ packingListNumber: 'PL-030-SC1' }),
      initFromMultiShipments: jest.fn().mockResolvedValue({ packingListNumber: 'PL-030-SC1' }),
      initFromMultiStuffings: jest.fn().mockResolvedValue({ packingListNumber: 'PL-030-SC1' }),
      initFromExecutionGroups: jest.fn().mockResolvedValue({ packingListNumber: 'PL-030-SC1' }),
      previewNextNumber: jest.fn().mockResolvedValue({ packingListNumber: 'PL-030-SC1', sequenceNumber: 30 }),
      setInitialSequence: jest.fn().mockResolvedValue({ sequence: 30 }),
      uploadSignatureOrStamp: jest.fn().mockResolvedValue('/uploads/file.png'),
      generate: jest.fn().mockResolvedValue({ id: 1, packingListNumber: 'PL-030-SC1' }),
      regenerate: jest.fn().mockResolvedValue({ id: 1, packingListNumber: 'PL-030-SC1' }),
      create: jest.fn().mockResolvedValue({ id: 1, packingListNumber: 'PL-030-SC1' }),
      findAll: jest.fn().mockResolvedValue({ data: [], total: 0, totalPages: 0 }),
      findOne: jest.fn().mockResolvedValue({ id: 1, packingListNumber: 'PL-030-SC1' }),
      update: jest.fn().mockResolvedValue({ id: 1, status: 'Issued' }),
      remove: jest.fn().mockResolvedValue({ message: 'Deleted' }),
    };

    controller = new PackingListsController(mockService);
  });

  it('delegates CRUD, generate, regenerate, and init routes cleanly', async () => {
    await controller.initFromShipment(21, mockReq);
    expect(mockService.initFromShipment).toHaveBeenCalledWith(21, mockReq.user);

    await controller.initFromStuffingGroup(77, mockReq);
    expect(mockService.initFromStuffingGroup).toHaveBeenCalledWith(77, mockReq.user);

    await controller.initFromMultiShipments('21,22', mockReq);
    expect(mockService.initFromMultiShipments).toHaveBeenCalledWith('21,22', mockReq.user);

    await controller.generate({ shipmentId: 21 } as any, mockReq);
    expect(mockService.generate).toHaveBeenCalledWith({ shipmentId: 21 }, mockReq.user);

    await controller.regenerate({ shipmentId: 21 } as any, mockReq);
    expect(mockService.regenerate).toHaveBeenCalledWith({ shipmentId: 21 }, mockReq.user);

    await controller.regenerateById(5, mockReq);
    expect(mockService.regenerate).toHaveBeenCalledWith({ id: 5 }, mockReq.user);

    await controller.findAll({ page: 1 } as any, mockReq);
    expect(mockService.findAll).toHaveBeenCalledWith({ page: 1 }, mockReq.user);

    await controller.findOne(5, mockReq);
    expect(mockService.findOne).toHaveBeenCalledWith(5, mockReq.user);

    await controller.update(5, { status: 'Issued' } as any, mockReq);
    expect(mockService.update).toHaveBeenCalledWith(5, { status: 'Issued' }, mockReq.user);

    await controller.remove(5, mockReq);
    expect(mockService.remove).toHaveBeenCalledWith(5, mockReq.user);
  });

  it('validates upload and sequence endpoints', async () => {
    await expect(controller.setInitialSequence(0, mockReq)).rejects.toThrow(
      BadRequestException,
    );
    await expect(controller.uploadSignature(undefined as any)).rejects.toThrow(
      BadRequestException,
    );
    await expect(controller.uploadStamp(undefined as any)).rejects.toThrow(
      BadRequestException,
    );

    const res = await controller.uploadSignature({ filename: 'sig.png' } as any);
    expect(res).toEqual({ url: '/uploads/file.png' });
  });

  it('defines independent RBAC permissions on controller routes', () => {
    const getPerms = (method: keyof PackingListsController) =>
      Reflect.getMetadata(ANY_PERMISSIONS_KEY, controller[method]);

    expect(getPerms('findAll')).toContain('packing_list:view');
    expect(getPerms('findOne')).toEqual(
      expect.arrayContaining([
        'packing_list:view',
        'packing_list:print',
        'packing_list:download',
      ]),
    );
    expect(getPerms('generate')).toContain('packing_list:create');
    expect(getPerms('create')).toContain('packing_list:create');
    expect(getPerms('regenerate')).toContain('packing_list:update');
    expect(getPerms('regenerateById')).toContain('packing_list:update');
    expect(getPerms('update')).toContain('packing_list:update');
    expect(getPerms('remove')).toContain('packing_list:delete');
  });
});
