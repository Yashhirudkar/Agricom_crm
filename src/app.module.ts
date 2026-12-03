import { Logger, Module, MiddlewareConsumer, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { SalesContractsModule } from './sales-contracts/sales-contracts.module';
import { ExportInvoicesModule } from './export-invoices/export-invoices.module';
import { ExportInvoice } from './export-invoices/models/export-invoice.model';
import { ExportInvoiceSequence } from './export-invoices/models/export-invoice-sequence.model';
import { ExportInvoiceStuffingGroup } from './export-invoices/models/export-invoice-stuffing-group.model';
import { PackingListsModule } from './packing-lists/packing-lists.module';
import { PackingList } from './packing-lists/models/packing-list.model';
import { PackingListSequence } from './packing-lists/models/packing-list-sequence.model';
import { PackingListStuffingGroup } from './packing-lists/models/packing-list-stuffing-group.model';
import { DomesticBank } from './banks/models/domestic-bank.model';
import { NostroBank } from './banks/models/nostro-bank.model';
import { CurrencyAccount } from './banks/models/currency-account.model';
import { BanksModule } from './banks/banks.module';
import { SequelizeModule } from '@nestjs/sequelize';
import { ScheduleModule } from '@nestjs/schedule';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { ClientsModule } from './clients/modules/clients.module';
import { UsersModule } from './users/modules/users.module';
import { AuthModule } from './auth/modules/auth.module';
import { RbacModule } from './rbac/modules/rbac.module';
import { CompaniesModule } from './companies/modules/companies.module';
import { Client } from './clients/models/client.model';
import { User } from './users/models/user.model';
import { UserSession } from './users/models/user-session.model';
import { Role } from './rbac/models/role.model';
import { UserRole } from './rbac/models/user-role.model';
import { Company } from './companies/models/company.model';
import { UserCompany } from './users/models/user-company.model';
import { UserInvitation } from './users/models/user-invitation.model';
import { AuditLog } from './audit/models/audit-log.model';
import { Department } from './companies/models/department.model';
import { Designation } from './hrms/models/designation.model';
import { Employee } from './hrms/models/employee.model';
import { EmployeeDocument } from './hrms/models/employee-document.model';
import { Branch } from './hrms/models/branch.model';
import { EmployeeLifecycleLog } from './hrms/models/employee-lifecycle-log.model';
import { CompanyHrPolicy } from './companies/models/company-hr-policy.model';
import { LeaveType } from './hrms/models/leave-type.model';
import { EmployeeLeaveBalance } from './hrms/models/employee-leave-balance.model';
import { LeaveBalanceHistory } from './hrms/models/leave-balance-history.model';
import { LeaveRequest } from './hrms/models/leave-request.model';
import { LeaveApprovalStep } from './hrms/models/leave-approval-step.model';
import { LeaveApprovalLog } from './hrms/models/leave-approval-log.model';
import { LeaveRequestHandoverUser } from './hrms/models/leave-request-handover-user.model';
import { AuditModule } from './audit/modules/audit.module';
import { HrmsModule } from './hrms/modules/hrms.module';
import { ProfileModule } from './profile/profile.module';
import { UserPreference } from './users/models/user-preference.model';
import { UserPasswordHistory } from './users/models/user-password-history.model';
import { ProfileActivityLog } from './profile/models/profile-activity-log.model';
import { HolidaysModule } from './holidays/holidays.module';
import { Holiday } from './holidays/models/holiday.model';
import { HolidayCompany } from './holidays/models/holiday-company.model';
import { AttendanceModule } from './attendance/attendance.module';
import { Shift } from './attendance/models/shift.model';
import { AttendanceRecord } from './attendance/models/attendance-record.model';
import { AttendanceLog } from './attendance/models/attendance-log.model';
import { AttendanceException } from './attendance/models/attendance-exception.model';

import { performance } from 'node:perf_hooks';
import { validateProductionSchema } from './common/production-schema-readiness';

import { AttachmentsModule } from './attachments/modules/attachments.module';
import { SystemModule } from './system/modules/system.module';
import { BusinessTransactionsModule } from './system/modules/business-transactions.module';
import { BusinessTransaction } from './system/models/business-transaction.model';
import { BusinessTransactionCounter } from './system/models/business-transaction-counter.model';

import { AuditMiddleware } from './audit/middlewares/audit.middleware';

// New dynamic RBAC and Sidebar models
import { AppModule as AppModuleModel } from './system/models/app-module.model';
import { ModuleResource } from './system/models/module-resource.model';
import { ResourceAction } from './system/models/resource-action.model';
import { SidebarFolder } from './system/models/sidebar-folder.model';
import { SidebarItem } from './system/models/sidebar-item.model';
import { SystemAuditLog } from './system/models/system-audit-log.model';
import { RoleActionPermission } from './rbac/models/role-action-permission.model';
import { PermissionGroup } from './rbac/models/permission-group.model';
import { PermissionGroupModule } from './rbac/models/permission-group-module.model';
import { RolePermissionGroup } from './rbac/models/role-permission-group.model';
import { ClientFolderAccess } from './clients/models/client-folder-access.model';
import { ClientItemAccess } from './clients/models/client-item-access.model';
import { ClientModuleAccess } from './clients/models/client-module-access.model';
import { ClientActionAccess } from './clients/models/client-action-access.model';
import { MastersModule } from './masters/masters.module';
import { Category } from './masters/category/category.model';
import { PartnerRole } from './masters/partner-role/partner-role.model';
import { Product } from './masters/product/product.model';
import { Partner } from './masters/partner/partner.model';
import { PartnerContact } from './masters/partner/partner-contact.model';
import { PartnerProduct } from './masters/partner/partner-product.model';
import { PartnerFollowUp } from './masters/partner/partner-followup.model';
import { PartnerDnbReport } from './masters/partner/partner-dnb-report.model';
import { PartnerRoleDynamicConfig } from './masters/partner-role/partner-role-dynamic-config.model';
import { PartnerDynamicConfigHistory } from './masters/partner-role/partner-dynamic-config-history.model';
import { PartnerDynamicValues } from './masters/partner/partner-dynamic-values.model';
import { BagType } from './masters/bag-specs/models/bag-type.model';
import { PackingType } from './masters/bag-specs/models/packing-type.model';
import { BagSpecification } from './masters/bag-specs/models/bag-specification.model';
import { ProductBagAssignment } from './masters/bag-specs/models/product-bag-assignment.model';
import { Currency } from './masters/currency/currency.model';

import { ShipmentType } from './masters/shipment-type/shipment-type.model';
import { PaymentTerm } from './masters/payment-term/payment-term.model';
import { TradeDocument } from './masters/trade-document/trade-document.model';
import { SalesContract } from './sales-contracts/models/sales-contract.model';
import { SalesContractItem } from './sales-contracts/models/sales-contract-item.model';
import { SalesContractShipment } from './sales-contracts/models/sales-contract-shipment.model';
import { SalesContractDocument } from './sales-contracts/models/sales-contract-document.model';
import { SalesContractDocumentFile } from './sales-contracts/models/sales-contract-document-file.model';
import { ShipmentStuffing } from './sales-contracts/models/shipment-stuffing.model';
import { StuffingExecutionGroup } from './sales-contracts/models/stuffing-execution-group.model';
import { StuffingExecutionGroupItem } from './sales-contracts/models/stuffing-execution-group-item.model';
import { Attachment } from './attachments/models/attachment.model';
import { PurchaseContract } from './purchase-contracts/models/purchase-contract.model';
import { PurchaseContractItem } from './purchase-contracts/models/purchase-contract-item.model';
import { PurchaseContractShipment } from './purchase-contracts/models/purchase-contract-shipment.model';
import { PurchaseContractRequiredDocument } from './purchase-contracts/models/purchase-contract-required-document.model';
import { PurchaseContractActivity } from './purchase-contracts/models/purchase-contract-activity.model';
import { PurchaseContractAttachment } from './purchase-contracts/models/purchase-contract-attachment.model';
import { PurchaseContractsModule } from './purchase-contracts/purchase-contracts.module';
import { Enquiry } from './enquiries/models/enquiry.model';
import { TransportDetail } from './enquiries/models/transport-detail.model';
import { EnquiryDestination } from './enquiries/models/enquiry-destination.model';
import { EnquiryActivityLog } from './enquiries/models/enquiry-activity-log.model';
import { Logistics } from './logistics/models/logistics.model';
import { FreightQuote } from './logistics/models/freight-quote.model';
import { FreightRoute } from './logistics/models/freight-route.model';
import { FreightRate } from './logistics/models/freight-rate.model';
import { LogisticsRoute } from './logistics/models/logistics-route.model';
import { FreightChargeMaster } from './logistics/models/freight-charge-master.model';
import { FreightQuoteCharge } from './logistics/models/freight-quote-charge.model';
import { FreightQuoteContainerRate } from './logistics/models/freight-quote-container-rate.model';
import { MonthlyStockSummary } from './logistics/models/monthly-stock-summary.model';
import { MonthlyStockSummaryCountry } from './logistics/models/monthly-stock-summary-country.model';
import { MonthlyStockSection } from './logistics/models/monthly-stock-section.model';
import { MonthlyStockSectionColumn } from './logistics/models/monthly-stock-section-column.model';
import { MonthlyStockSectionRow } from './logistics/models/monthly-stock-section-row.model';
import { MonthlyStockRowCell } from './logistics/models/monthly-stock-row-cell.model';
import { LogisticsModule } from './logistics/logistics.module';

import { TasksModule } from './tasks/tasks.module';
import { EnquiriesModule } from './enquiries/enquiries.module';
import { LocationsModule } from './locations/locations.module';
import { NotificationsModule } from './notifications/notifications.module';
import { Notification } from './notifications/models/notification.model';
import { NotificationLog } from './notifications/models/notification-log.model';
import { FollowUpManagementModule } from './follow-up-management/follow-up-management.module';
import { QuotationsModule } from './quotations/quotations.module';
import { ReportsModule } from './reports/reports.module';
import { StockModule } from './stock/stock.module';
import { MonthlyTargetsModule } from './monthly-targets/monthly-targets.module';
import { MonthlyTarget } from './monthly-targets/models/monthly-target.model';
import { ExchangeRateModule } from './exchange-rates/exchange-rate.module';
import { ExchangeRate } from './exchange-rates/models/exchange-rate.model';
import { Quotation } from './quotations/models/quotation.model';
import { QuotationItem } from './quotations/models/quotation-item.model';
import { QuotationSequence } from './quotations/models/quotation-sequence.model';
import {
  Task,
  TaskSequence,
  TaskStatus,
  TaskPriority,
  TaskAssignee,
  TaskActivity,
  TaskComment,
  TaskAttachment,
  TaskLabel,
  TaskLabelMap,
} from './tasks/models';

import { ChatModule } from './chat/chat.module';
import {
  Conversation,
  ConversationSetting,
  ConversationMember,
  Message,
  MessageReaction,
  MessageAttachment,
  MessageMention,
  MessageReadState,
  MessageVersion,
  MessagePin,
  MessagePoll,
  MessagePollOption,
  MessagePollVote,
  ConversationDraft,
  ConversationLabel,
  ConversationLabelMap,
  ConversationTemplate,
  ChatPolicy,
  ChatFeatureFlag,
  ScheduledMessage,
  ConversationPermissionOverride,
  RetentionPolicy,
} from './chat/models';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 300, // global default limit: 300 requests per minute
      },
    ]),
    ScheduleModule.forRoot(),
    EventEmitterModule.forRoot(),
    SequelizeModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const env = configService.get<string>('NODE_ENV') || 'development';
        const isDevelopment = env === 'development' || env === 'test';
        const shouldSync =
          isDevelopment && configService.get<string>('DB_SYNC') === 'true';
        const configuredSlowQueryThreshold = Number(
          configService.get<string>('DB_SLOW_QUERY_MS') ?? '500',
        );
        const slowQueryThresholdMs =
          Number.isFinite(configuredSlowQueryThreshold) &&
          configuredSlowQueryThreshold > 0
            ? configuredSlowQueryThreshold
            : 500;
        const databaseLogger = new Logger('Database');
        const connectionStartTimes = new WeakMap<object, number>();
        let initialConnectionLogged = false;
        let schemaValidation: Promise<void> | undefined;

        return {
          dialect: 'postgres',
          host: configService.get<string>('DB_HOST'),
          port: configService.get<number>('DB_PORT'),
          username: configService.get<string>('DB_USERNAME'),
          password: configService.get<string>('DB_PASSWORD'),
          database: configService.get<string>('DB_NAME'),
          models: [
            Client,
            Company,
            User,
            UserSession,
            Role,
            UserRole,
            UserCompany,
            UserInvitation,
            AuditLog,
            Department,
            Designation,
            Employee,
            EmployeeDocument,
            Branch,
            Holiday,
            HolidayCompany,
            EmployeeLifecycleLog,
            CompanyHrPolicy,
            LeaveType,
            EmployeeLeaveBalance,
            LeaveBalanceHistory,
            LeaveRequest,
            LeaveApprovalStep,
            LeaveApprovalLog,
            LeaveRequestHandoverUser,
            UserPreference,
            UserPasswordHistory,
            ProfileActivityLog,
            Shift,
            AttendanceRecord,
            AttendanceLog,
            AttendanceException,
            AppModuleModel,
            ModuleResource,
            ResourceAction,
            SidebarFolder,
            SidebarItem,
            SystemAuditLog,
            BusinessTransaction,
            BusinessTransactionCounter,
            RoleActionPermission,
            PermissionGroup,
            PermissionGroupModule,
            RolePermissionGroup,
            ClientFolderAccess,
            ClientItemAccess,
            ClientModuleAccess,
            ClientActionAccess,
            Category,
            PartnerRole,
            Product,
            Partner,
            PartnerContact,
            PartnerProduct,
            PartnerFollowUp,
            PartnerDnbReport,
            PartnerRoleDynamicConfig,
            PartnerDynamicConfigHistory,
            PartnerDynamicValues,
            BagType,
            PackingType,
            BagSpecification,
            ProductBagAssignment,
            Currency,

            ShipmentType,
            PaymentTerm,
            TradeDocument,
            SalesContract,
            SalesContractItem,
            SalesContractShipment,
            SalesContractDocument,
            SalesContractDocumentFile,
            ShipmentStuffing,
            StuffingExecutionGroup,
            StuffingExecutionGroupItem,
            Attachment,
            PurchaseContract,
            PurchaseContractItem,
            PurchaseContractShipment,
            PurchaseContractRequiredDocument,
            PurchaseContractActivity,
            PurchaseContractAttachment,
            Enquiry,
            TransportDetail,
            EnquiryDestination,
            EnquiryActivityLog,
            Task,
            TaskSequence,
            TaskStatus,
            TaskPriority,
            TaskAssignee,

            TaskActivity,
            TaskComment,
            TaskAttachment,
            TaskLabel,
            TaskLabelMap,
            Notification,
            NotificationLog,
            Conversation,
            ConversationSetting,
            ConversationMember,
            Message,
            MessageReaction,
            MessageAttachment,
            MessageMention,
            MessageReadState,
            MessageVersion,
            MessagePin,
            MessagePoll,
            MessagePollOption,
            MessagePollVote,
            ConversationDraft,
            ConversationLabel,
            ConversationLabelMap,
            ConversationTemplate,
            ChatPolicy,
            ChatFeatureFlag,
            ScheduledMessage,
            ConversationPermissionOverride,
            RetentionPolicy,
            Quotation,
            QuotationItem,
            QuotationSequence,
            Logistics,
            LogisticsRoute,
            FreightQuote,
            FreightRoute,
            FreightRate,
            FreightChargeMaster,
            FreightQuoteContainerRate,
            FreightQuoteCharge,
            MonthlyStockSummary,
            MonthlyStockSummaryCountry,
            MonthlyStockSection,
            MonthlyStockSectionColumn,
            MonthlyStockSectionRow,
            MonthlyStockRowCell,
            MonthlyTarget,
            ExchangeRate,
            ExportInvoice,
            ExportInvoiceSequence,
            ExportInvoiceStuffingGroup,
            PackingList,
            PackingListSequence,
            PackingListStuffingGroup,
            DomesticBank,
            NostroBank,
            CurrencyAccount,
          ],
          autoLoadModels: true,
          synchronize: shouldSync,
          sync: { alter: shouldSync, force: false },
          hooks: {
            beforeConnect: (config) => {
              connectionStartTimes.set(config, performance.now());
            },
            afterConnect: async (connection, config) => {
              if (env === 'production') {
                if (!schemaValidation) {
                  schemaValidation = validateProductionSchema(
                    connection as {
                      query: (
                        sql: string,
                        values?: unknown[],
                      ) => Promise<{ rows: Array<Record<string, string>> }>;
                    },
                  ).catch((error) => {
                    schemaValidation = undefined;
                    throw error;
                  });
                }
                await schemaValidation;
              }
              if (initialConnectionLogged) return;
              const startedAt = connectionStartTimes.get(config);
              if (startedAt === undefined) return;
              initialConnectionLogged = true;
              databaseLogger.log(
                `Database Connection .......... ${(performance.now() - startedAt).toFixed(1)}ms`,
              );
            },
          },
          benchmark: true,
          logging: (sql: string, durationMs?: number) => {
            if (
              typeof durationMs !== 'number' ||
              durationMs < slowQueryThresholdMs
            ) {
              return;
            }

            const redactedSql = sql
              .replace(/'(?:''|[^'])*'/g, "'[redacted]'")
              .replace(/\b\d+(?:\.\d+)?\b/g, '?')
              .replace(/\s+/g, ' ');
            const loggedSql = isDevelopment
              ? redactedSql
              : redactedSql.slice(0, 1000);
            databaseLogger.warn(
              `Slow query (${durationMs.toFixed(1)}ms): ${loggedSql}`,
            );
          },
          retryAttempts: 0,
        };
      },
    }),
    ClientsModule,
    UsersModule,
    AuthModule,
    RbacModule,
    CompaniesModule,
    AuditModule,
    HrmsModule,
    AttachmentsModule,
    SystemModule,
    BusinessTransactionsModule,
    HolidaysModule,
    ProfileModule,
    AttendanceModule,
    MastersModule,
    TasksModule,
    SalesContractsModule,
    PurchaseContractsModule,
    EnquiriesModule,
    LocationsModule,
    NotificationsModule,
    FollowUpManagementModule,
    ChatModule,
    QuotationsModule,
    LogisticsModule,
    ReportsModule,
    StockModule,
    MonthlyTargetsModule,
    ExchangeRateModule,
    ExportInvoicesModule,
    PackingListsModule,
    BanksModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(AuditMiddleware).forRoutes('*path');
  }
}
