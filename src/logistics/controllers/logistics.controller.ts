import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  ParseUUIDPipe,
  Body,
  Param,
  Query,
  Req,
  ParseIntPipe,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { getAttachmentMulterConfig } from '../../attachments/config/multer.config';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../rbac/guards/permissions.guard';
import { RequirePermission } from '../../rbac/decorators/require-permission.decorator';
import { AuditLog } from '../../audit/decorators/audit-log.decorator';

import { LogisticsService } from '../services/logistics.service';
import { QueryLogisticsDto } from '../dto/query-logistics.dto';
import {
  CreateFreightQuoteDto,
  UpdateFreightQuoteDto,
} from '../dto/create-freight-quote.dto';
import { CreateChargeMasterDto } from '../dto/create-charge-master.dto';
import { UpdateLogisticsStatusDto } from '../dto/update-logistics-status.dto';
import { RequireAnyPermission } from '../../rbac/decorators/require-any-permission.decorator';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('logistics')
export class LogisticsController {
  constructor(private readonly service: LogisticsService) {}

  @Get('fix-db')
  async fixDb() {
    return this.service.fixDb();
  }

  // ─── Charge Master Endpoints ──────────────────────────────────────────────────
  @Get('charge-master')
  @RequireAnyPermission('logistics:view', 'enquiry:read')
  async getChargeMaster(@Query('mode') mode?: string) {
    return this.service.getChargeMaster(mode);
  }

  @Post('charge-master')
  @RequirePermission('logistics:update')
  @HttpCode(HttpStatus.CREATED)
  async createChargeMaster(@Body() dto: CreateChargeMasterDto) {
    return this.service.createChargeMaster(dto);
  }

  @Get('quotes/location-options')
  @RequirePermission('logistics:view')
  async getDirectQuoteLocationOptions(@Req() req: any) {
    return this.service.getDirectQuoteLocationOptions(req.user?.companyId);
  }

  // ─── All Freight Quotes (Centralized Repository) ──────────────────────────
  @Get('quotes')
  @RequirePermission('logistics:view')
  async getAllFreightQuotes(
    @Query()
    query: {
      search?: string;
      businessReference?: string;
      transportMode?: string;
      isPreferred?: string;
      status?: string;
      product?: string;
      origin?: string;
      destination?: string;
      originCountry?: string;
      originCountryId?: string;
      originCity?: string;
      originPlace?: string;
      destinationCountry?: string;
      destinationCity?: string;
      destinationPlace?: string;
      zipCode?: string;
      dateFrom?: string;
      dateTo?: string;
      page?: string;
      limit?: string;
      sortBy?: string;
      sortDir?: string;
    },
    @Req() req: any,
  ) {
    const companyId = req.user?.companyId;
    return this.service.getAllFreightQuotes(
      {
        ...query,
        originCountryId: query.originCountryId,
        isPreferred:
          query.isPreferred === 'true'
            ? true
            : query.isPreferred === 'false'
              ? false
              : undefined,
        page: query.page ? parseInt(query.page, 10) : 1,
        limit: query.limit ? parseInt(query.limit, 10) : 15,
      },
      companyId,
    );
  }

  @Get()
  @RequirePermission('logistics:view')
  async findQueue(@Query() query: QueryLogisticsDto, @Req() req: any) {
    const companyId = req.user?.companyId;
    return this.service.findQueue(query, companyId, req.user?.userId);
  }

  @Get('queue')
  @RequirePermission('logistics:view')
  async findQueueAlias(@Query() query: QueryLogisticsDto, @Req() req: any) {
    const companyId = req.user?.companyId;
    return this.service.findQueue(query, companyId, req.user?.userId);
  }

  @Get('freight-confirmations')
  @RequirePermission('logistics:view')
  async findFreightConfirmations(
    @Query() query: QueryLogisticsDto,
    @Req() req: any,
  ) {
    const companyId = req.user?.companyId;
    return this.service.findFreightConfirmationQueue(query, companyId);
  }

  @Get('freight-confirmations/unread-status')
  @RequirePermission('logistics:view')
  async getFreightConfirmationsUnreadStatus(@Req() req: any) {
    const companyId = req.user?.companyId;
    return this.service.getFreightConfirmationUnreadStatus(companyId);
  }

  @Patch('freight-confirmations/mark-viewed')
  @RequirePermission('logistics:view')
  async markFreightConfirmationsViewed(@Req() req: any) {
    const companyId = req.user?.companyId;
    return this.service.markFreightConfirmationsViewed(companyId);
  }

  @Post('enquiry/:enquiryId/hide')
  @RequirePermission('logistics:view')
  async hideEnquiryFromTransport(
    @Param('enquiryId', ParseUUIDPipe) enquiryId: string,
    @Req() req: any,
  ) {
    return this.service.hideEnquiryFromTransport(
      enquiryId,
      req.user?.userId,
      req.user?.companyId,
    );
  }

  @Delete('enquiry/:enquiryId/hide')
  @RequirePermission('logistics:view')
  async unhideEnquiryFromTransport(
    @Param('enquiryId', ParseUUIDPipe) enquiryId: string,
    @Req() req: any,
  ) {
    return this.service.unhideEnquiryFromTransport(
      enquiryId,
      req.user?.userId,
      req.user?.companyId,
    );
  }

  // ─── Details Lookup & Auto-Initialization ────────────────────────────────────
  @Get('enquiry/:enquiryId')
  @RequireAnyPermission('logistics:view', 'enquiry:read') // Enquiry users can view logistics in read-only mode
  async getDetails(
    @Param('enquiryId') enquiryId: string,
    @Req() req: any,
    @Query('shipmentId') shipmentIdQuery?: string,
    @Query('from') from?: string,
  ) {
    const companyId = req.user?.companyId;
    const shipmentId = shipmentIdQuery ? Number(shipmentIdQuery) : undefined;
    if (
      shipmentIdQuery !== undefined &&
      (!Number.isSafeInteger(shipmentId) || shipmentId <= 0)
    ) {
      throw new BadRequestException('shipmentId must be a positive integer');
    }
    return this.service.getDetails(enquiryId, companyId, shipmentId, from);
  }

  // ─── Add Direct Freight Quote ────────────────────────────────────────────────
  @Post('direct-quotes')
  @RequirePermission('logistics:update')
  @HttpCode(HttpStatus.CREATED)
  async createDirectFreightQuote(
    @Body() dto: CreateFreightQuoteDto,
    @Req() req: any,
  ) {
    const companyId = req.user?.companyId;
    return this.service.createDirectFreightQuote(dto, req.user, companyId);
  }

  // ─── Edit Direct Freight Quote ────────────────────────────────────────────────
  @Patch('direct-quotes/:quoteId')
  @RequirePermission('logistics:update')
  async updateDirectFreightQuote(
    @Param('quoteId', ParseIntPipe) quoteId: number,
    @Body() dto: UpdateFreightQuoteDto,
    @Req() req: any,
  ) {
    const companyId = req.user?.companyId;
    return this.service.updateDirectFreightQuote(
      quoteId,
      dto,
      req.user,
      companyId,
      req.userPermissions,
    );
  }

  // ─── Delete Direct Freight Quote ────────────────────────────────────────────────
  @Delete('direct-quotes/:quoteId')
  @RequirePermission('logistics:update')
  async deleteDirectFreightQuote(
    @Param('quoteId', ParseIntPipe) quoteId: number,
    @Req() req: any,
  ) {
    const companyId = req.user?.companyId;
    return this.service.deleteDirectFreightQuote(
      quoteId,
      req.user,
      companyId,
      req.userPermissions,
    );
  }

  // ─── Add Freight Quote ───────────────────────────────────────────────────────
  @Post(':id/quotes')
  @RequirePermission('logistics:update')
  @HttpCode(HttpStatus.CREATED)
  async createFreightQuote(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateFreightQuoteDto,
    @Req() req: any,
  ) {
    const companyId = req.user?.companyId;
    return this.service.createFreightQuote(id, dto, req.user, companyId);
  }

  // ─── Edit Freight Quote ──────────────────────────────────────────────────────
  @Patch(':id/quotes/:quoteId')
  @RequirePermission('logistics:update')
  async updateFreightQuote(
    @Param('id', ParseIntPipe) id: number,
    @Param('quoteId', ParseIntPipe) quoteId: number,
    @Body() dto: UpdateFreightQuoteDto,
    @Req() req: any,
  ) {
    const companyId = req.user?.companyId;
    return this.service.updateFreightQuote(
      id,
      quoteId,
      dto,
      req.user,
      companyId,
      req.userPermissions,
    );
  }

  // ─── Delete Freight Quote ────────────────────────────────────────────────────
  @Delete(':id/quotes/:quoteId')
  @RequirePermission('logistics:update')
  async deleteFreightQuote(
    @Param('id', ParseIntPipe) id: number,
    @Param('quoteId', ParseIntPipe) quoteId: number,
    @Query('shipmentId') shipmentIdQuery: string | undefined,
    @Query('from') from: string | undefined,
    @Req() req: any,
  ) {
    const companyId = req.user?.companyId;
    const shipmentId = shipmentIdQuery ? Number(shipmentIdQuery) : undefined;
    if (
      shipmentIdQuery !== undefined &&
      (!Number.isSafeInteger(shipmentId) || shipmentId <= 0)
    ) {
      throw new BadRequestException('shipmentId must be a positive integer');
    }
    return this.service.deleteFreightQuote(
      id,
      quoteId,
      req.user,
      companyId,
      shipmentId,
      req.userPermissions,
      from,
    );
  }

  // ─── Toggle Preferred Quote ──────────────────────────────────────────────────
  @Patch(':id/quotes/:quoteId/preferred')
  @RequirePermission('logistics:update')
  async setPreferredQuote(
    @Param('id', ParseIntPipe) id: number,
    @Param('quoteId', ParseIntPipe) quoteId: number,
    @Query('shipmentId') shipmentIdQuery: string | undefined,
    @Req() req: any,
  ) {
    const companyId = req.user?.companyId;
    const shipmentId = shipmentIdQuery ? Number(shipmentIdQuery) : undefined;
    if (
      shipmentIdQuery !== undefined &&
      (!Number.isSafeInteger(shipmentId) || shipmentId <= 0)
    ) {
      throw new BadRequestException('shipmentId must be a positive integer');
    }
    return this.service.setPreferredQuote(
      id,
      quoteId,
      req.user,
      companyId,
      shipmentId,
      req.userPermissions,
    );
  }

  // ─── Update Logistics Status & Header Details ────────────────────────────────
  @Patch(':id/status')
  @RequirePermission('logistics:update')
  async updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateLogisticsStatusDto,
    @Req() req: any,
  ) {
    const companyId = req.user?.companyId;
    return this.service.updateStatus(
      id,
      dto,
      req.user,
      companyId,
      req.userPermissions,
    );
  }

  // ─── Direct Shipment Transport Workspace ──────────────────────────────────
  @Get('shipments/:shipmentId/workspace')
  @RequireAnyPermission('logistics:view', 'enquiry:read')
  async getShipmentWorkspace(
    @Param('shipmentId', ParseIntPipe) shipmentId: number,
    @Query('from') from: string | undefined,
    @Req() req: any,
  ) {
    return this.service.getShipmentWorkspace(
      shipmentId,
      req.user,
      req.user?.companyId,
      from,
    );
  }

  // ─── Execute Single Shipment ────────────────────────────────────────────────
  @Post('shipments/:shipmentId/execute')
  @RequirePermission('logistics:update')
  async executeShipment(
    @Param('shipmentId', ParseIntPipe) shipmentId: number,
    @Req() req: any,
  ) {
    const companyId = req.user?.companyId;
    return this.service.executeShipment(shipmentId, req.user, companyId);
  }

  // ─── Generate Shipment ───────────────────────────────────────────────────────
  @Post(':id/generate-shipment')
  @RequirePermission('logistics:update')
  @HttpCode(HttpStatus.CREATED)
  async generateShipment(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: any,
  ) {
    const companyId = req.user?.companyId;
    return this.service.generateShipment(id, req.user, companyId);
  }

  // ─── Get Attachments List ────────────────────────────────────────────────────
  @Get(':id/attachments')
  @RequireAnyPermission('logistics:view', 'enquiry:read') // Enquiry users can view attachments in read-only mode
  async getAttachments(@Param('id', ParseIntPipe) id: number) {
    return this.service.getAttachments(id);
  }

  // ─── Upload Attachment ───────────────────────────────────────────────────────
  @Post(':id/attachments')
  @RequirePermission('logistics:update')
  @UseInterceptors(FileInterceptor('file', getAttachmentMulterConfig()))
  async uploadAttachment(
    @Param('id', ParseIntPipe) id: number,
    @Body('category') category: string,
    @UploadedFile() file: Express.Multer.File,
    @Req() req: any,
  ) {
    const companyId = req.user?.companyId;
    return this.service.uploadAttachment(
      id,
      category,
      file,
      req.user,
      companyId,
    );
  }

  // ─── Delete Attachment ───────────────────────────────────────────────────────
  @Delete(':id/attachments/:attachmentId')
  @RequirePermission('logistics:update')
  async deleteAttachment(
    @Param('id', ParseIntPipe) id: number,
    @Param('attachmentId', ParseIntPipe) attachmentId: number,
    @Req() req: any,
  ) {
    const companyId = req.user?.companyId;
    return this.service.deleteAttachment(id, attachmentId, req.user, companyId);
  }

  // ─── Timeline Operational Log Trail ─────────────────────────────────────────
  @Get(':id/activity')
  @RequirePermission('logistics:view')
  async getActivities(@Param('id', ParseIntPipe) id: number) {
    return this.service.getActivities(id);
  }
}
