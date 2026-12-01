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
import { ExportInvoicesService } from './services/export-invoices.service';
import { CreateExportInvoiceDto } from './dto/create-export-invoice.dto';
import { UpdateExportInvoiceDto } from './dto/update-export-invoice.dto';
import { QueryExportInvoiceDto } from './dto/query-export-invoice.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../rbac/guards/permissions.guard';
import { RequireAnyPermission } from '../rbac/decorators/require-any-permission.decorator';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('export-invoices')
export class ExportInvoicesController {
  constructor(private readonly service: ExportInvoicesService) {}

  private resolveUserContext(req: any) {
    const user = req?.user;
    if (!user) return user;
    if (user.companyId || !req?.activeCompanyId) return user;
    return { ...user, companyId: req.activeCompanyId };
  }

  /**
   * Pre-populates ERP data for an export invoice from a shipment:
   * Sales Contract -> Purchase Contract -> Shipment -> Stuffing Execution -> Invoice
   */
  @Get('init/:shipmentId')
  @RequireAnyPermission(
    'export_invoice:create',
    'export_invoice:view',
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
   * Pre-populates combined Export Invoice data from a multi-shipment StuffingExecutionGroup
   */
  @Get('init-group/:stuffingGroupId')
  @RequireAnyPermission(
    'export_invoice:create',
    'export_invoice:view',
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
   * Pre-populates combined Export Invoice data from multiple selected shipmentIds
   */
  @Get('init-multi')
  @RequireAnyPermission(
    'export_invoice:create',
    'export_invoice:view',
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
   * Pre-populates combined Export Invoice data from multiple selected stuffingIds
   */
  @Get('init-stuffings')
  @RequireAnyPermission(
    'export_invoice:create',
    'export_invoice:view',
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
   * Pre-populates combined Export Invoice data from multiple executionGroupIds
   */
  @Get('init-groups')
  @RequireAnyPermission(
    'export_invoice:create',
    'export_invoice:view',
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
   * Previews next invoice number and sequence
   */
  @Get('next-number')
  @RequireAnyPermission(
    'export_invoice:view',
    'export_invoice:create',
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
  @RequireAnyPermission('export_invoice:create', 'export_invoice:update')
  async setInitialSequence(
    @Body('sequence') sequence: number,
    @Req() req: any,
  ) {
    if (!sequence || sequence < 1) {
      throw new BadRequestException('A valid initial sequence number >= 1 is required');
    }
    const companyId = req.user?.companyId || null;
    return this.service.setInitialSequence(companyId, sequence);
  }

  /**
   * Returns available bank options for currency
   */
  @Get('banks')
  @RequireAnyPermission(
    'export_invoice:view',
    'export_invoice:create',
    'shipments:view',
  )
  async getBankOptions(@Query('currency') currency?: string) {
    return this.service.getBankOptions(currency);
  }

  /**
   * Temporary upload for signature image
   */
  @Post('upload-signature')
  @RequireAnyPermission('export_invoice:create', 'export_invoice:update')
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
  @RequireAnyPermission('export_invoice:create', 'export_invoice:update')
  @UseInterceptors(FileInterceptor('file'))
  async uploadStamp(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('No stamp file uploaded');
    }
    const url = await this.service.uploadSignatureOrStamp(file, 'stamp');
    return { url };
  }

  /**
   * Creates an Export Invoice
   */
  @Post()
  @RequireAnyPermission('export_invoice:create', 'export_invoice:view')
  async create(@Body() dto: CreateExportInvoiceDto, @Req() req: any) {
    return this.service.create(dto, this.resolveUserContext(req));
  }

  /**
   * Lists Export Invoices
   */
  @Get()
  @RequireAnyPermission('export_invoice:view', 'shipments:view')
  async findAll(@Query() query: QueryExportInvoiceDto, @Req() req: any) {
    return this.service.findAll(query, this.resolveUserContext(req));
  }

  /**
   * Gets single Export Invoice by ID
   */
  @Get(':id')
  @RequireAnyPermission('export_invoice:view', 'shipments:view')
  async findOne(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
    return this.service.findOne(id, this.resolveUserContext(req));
  }

  /**
   * Updates an Export Invoice
   */
  @Put(':id')
  @RequireAnyPermission('export_invoice:update', 'export_invoice:create')
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateExportInvoiceDto,
    @Req() req: any,
  ) {
    return this.service.update(id, dto, this.resolveUserContext(req));
  }

  /**
   * Deletes an Export Invoice
   */
  @Delete(':id')
  @RequireAnyPermission('export_invoice:delete', 'export_invoice:update')
  async remove(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
    return this.service.remove(id, this.resolveUserContext(req));
  }
}

