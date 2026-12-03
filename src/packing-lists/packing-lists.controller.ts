import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  ParseIntPipe,
  Req,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { PackingListsService } from './services/packing-lists.service';
import { CreatePackingListDto } from './dto/create-packing-list.dto';
import { UpdatePackingListDto } from './dto/update-packing-list.dto';
import { QueryPackingListDto } from './dto/query-packing-list.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../rbac/guards/permissions.guard';
import { RequireAnyPermission } from '../rbac/decorators/require-any-permission.decorator';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('packing-lists')
export class PackingListsController {
  constructor(private readonly service: PackingListsService) {}

  private resolveUserContext(req: any) {
    const user = req?.user;
    if (!user) return user;
    if (user.companyId || !req?.activeCompanyId) return user;
    return { ...user, companyId: req.activeCompanyId };
  }

  /**
   * Pre-populates ERP data for a packing list from a shipment
   */
  @Get('init/:shipmentId')
  @RequireAnyPermission(
    'packing_list:create',
    'packing_list:view',
    'shipments:view',
    'shipment_stuffing_execution:view',
  )
  async initFromShipment(
    @Param('shipmentId', ParseIntPipe) shipmentId: number,
    @Req() req: any,
  ) {
    return this.service.initFromShipment(
      shipmentId,
      this.resolveUserContext(req),
    );
  }

  /**
   * Pre-populates combined Packing List data from a multi-shipment StuffingExecutionGroup
   */
  @Get('init-group/:stuffingGroupId')
  @RequireAnyPermission(
    'packing_list:create',
    'packing_list:view',
    'shipments:view',
    'shipment_stuffing_execution:view',
  )
  async initFromStuffingGroup(
    @Param('stuffingGroupId', ParseIntPipe) stuffingGroupId: number,
    @Req() req: any,
  ) {
    return this.service.initFromStuffingGroup(
      stuffingGroupId,
      this.resolveUserContext(req),
    );
  }

  /**
   * Pre-populates combined Packing List data from multiple selected shipmentIds
   */
  @Get('init-multi')
  @RequireAnyPermission(
    'packing_list:create',
    'packing_list:view',
    'shipments:view',
    'shipment_stuffing_execution:view',
  )
  async initFromMultiShipments(
    @Query('shipmentIds') shipmentIds: string,
    @Req() req: any,
  ) {
    return this.service.initFromMultiShipments(
      shipmentIds,
      this.resolveUserContext(req),
    );
  }

  /**
   * Pre-populates combined Packing List data from multiple selected stuffingIds
   */
  @Get('init-stuffings')
  @RequireAnyPermission(
    'packing_list:create',
    'packing_list:view',
    'shipments:view',
    'shipment_stuffing_execution:view',
  )
  async initFromMultiStuffings(
    @Query('stuffingIds') stuffingIds: string,
    @Req() req: any,
  ) {
    return this.service.initFromMultiStuffings(
      stuffingIds,
      this.resolveUserContext(req),
    );
  }

  /**
   * Pre-populates combined Packing List data from multiple executionGroupIds
   */
  @Get('init-groups')
  @RequireAnyPermission(
    'packing_list:create',
    'packing_list:view',
    'shipments:view',
    'shipment_stuffing_execution:view',
  )
  async initFromExecutionGroups(
    @Query('executionGroupIds') executionGroupIds: string,
    @Req() req: any,
  ) {
    return this.service.initFromExecutionGroups(
      executionGroupIds,
      this.resolveUserContext(req),
    );
  }

  /**
   * Previews next packing list number and sequence
   */
  @Get('next-number')
  @RequireAnyPermission(
    'packing_list:view',
    'packing_list:create',
    'shipments:view',
    'shipment_stuffing_execution:view',
  )
  async previewNextNumber(
    @Query('contractNumber') contractNumber: string,
    @Query('manualSequence') manualSequence: string,
    @Query('exportCommercialCode') exportCommercialCode: string,
    @Req() req: any,
  ) {
    const companyId = req.user?.companyId || req.activeCompanyId || null;
    return this.service.previewNextNumber(
      companyId,
      exportCommercialCode || contractNumber,
      manualSequence,
    );
  }

  /**
   * Sets initial sequence manually
   */
  @Post('sequence/initial')
  @RequireAnyPermission('packing_list:create', 'packing_list:update')
  async setInitialSequence(
    @Body('sequence') sequence: number,
    @Req() req: any,
  ) {
    if (!sequence || sequence < 1) {
      throw new BadRequestException(
        'A valid initial sequence number >= 1 is required',
      );
    }
    const companyId = req.user?.companyId || null;
    return this.service.setInitialSequence(companyId, sequence);
  }

  /**
   * Temporary upload for signature image
   */
  @Post('upload-signature')
  @RequireAnyPermission('packing_list:create', 'packing_list:update')
  @UseInterceptors(FileInterceptor('file'))
  async uploadSignature(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('No signature file uploaded');
    }
    const url = await this.service.uploadSignatureOrStamp(file, 'signature');
    return { url };
  }

  /**
   * Temporary upload for stamp image
   */
  @Post('upload-stamp')
  @RequireAnyPermission('packing_list:create', 'packing_list:update')
  @UseInterceptors(FileInterceptor('file'))
  async uploadStamp(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('No stamp file uploaded');
    }
    const url = await this.service.uploadSignatureOrStamp(file, 'stamp');
    return { url };
  }

  /**
   * Generates and saves a Packing List from ERP / Stuffing targets
   */
  @Post('generate')
  @RequireAnyPermission('packing_list:create', 'packing_list:view')
  async generate(@Body() dto: CreatePackingListDto, @Req() req: any) {
    return this.service.generate(dto, this.resolveUserContext(req));
  }

  /**
   * Regenerates an existing Packing List from latest ERP / Stuffing targets
   */
  @Post('regenerate')
  @RequireAnyPermission('packing_list:update', 'packing_list:create')
  async regenerate(@Body() dto: CreatePackingListDto, @Req() req: any) {
    return this.service.regenerate(dto, this.resolveUserContext(req));
  }

  /**
   * Creates a Packing List
   */
  @Post()
  @RequireAnyPermission('packing_list:create', 'packing_list:view')
  async create(@Body() dto: CreatePackingListDto, @Req() req: any) {
    return this.service.create(dto, this.resolveUserContext(req));
  }

  /**
   * Lists Packing Lists
   */
  @Get()
  @RequireAnyPermission('packing_list:view', 'shipments:view')
  async findAll(@Query() query: QueryPackingListDto, @Req() req: any) {
    return this.service.findAll(query, this.resolveUserContext(req));
  }

  /**
   * Gets single Packing List by ID
   */
  @Get(':id')
  @RequireAnyPermission(
    'packing_list:view',
    'packing_list:print',
    'packing_list:download',
    'shipments:view',
  )
  async findOne(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
    return this.service.findOne(id, this.resolveUserContext(req));
  }

  /**
   * Regenerates a specific Packing List by ID
   */
  @Post(':id/regenerate')
  @RequireAnyPermission('packing_list:update', 'packing_list:create')
  async regenerateById(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: any,
  ) {
    return this.service.regenerate({ id }, this.resolveUserContext(req));
  }

  /**
   * Updates a Packing List
   */
  @Put(':id')
  @RequireAnyPermission('packing_list:update', 'packing_list:create')
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePackingListDto,
    @Req() req: any,
  ) {
    return this.service.update(id, dto, this.resolveUserContext(req));
  }

  /**
   * Deletes a Packing List
   */
  @Delete(':id')
  @RequireAnyPermission('packing_list:delete', 'packing_list:update')
  async remove(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
    return this.service.remove(id, this.resolveUserContext(req));
  }
}
