import * as phase01 from './phase-01-core';
import * as phase02 from './phase-02-hrms';
import * as phase03 from './phase-03-attendance-leaves';
import * as phase04 from './phase-04-masters';
import * as phase05 from './phase-05-partners';
import * as phase06 from './phase-06-sales';
import * as phase07 from './phase-07-shipments';
import * as phase08 from './phase-08-tasks';
import * as phase09 from './phase-09-enquiries-followups-others';
import * as phase10 from './phase-10-chat';
import * as phase11 from './phase-11-purchase-contracts';
import * as phase13 from './phase-13-quotations';
import * as phase15 from './phase-15-logistics';
import * as phase19 from './phase-19-monthly-stock-summary';
import * as phase17 from './phase-17-freight-combined';
import * as phase25 from './phase-25-cargo-availability';
import * as phase26 from './phase-26-custom-locations';
import * as phase27 from './phase-27-notification-logs';
import * as phase28 from './phase-28-company-whatsapp';
import * as phase29 from './phase-29-enterprise-multi-tenant';
import * as phase30 from './phase-30-combined-migrations';
import * as phase31 from './phase-31-purchase-contract-currency';
import * as phase32 from './phase-32-purchase-contract-dispatch-to';
import * as phase33 from './phase-33-purchase-contract-unloading-date';
import * as phase34 from './phase-34-sales-contract-number-unique';
import * as phase35 from './phase-35-add-spec-fields-to-purchase-contracts';
import * as phase36 from './phase-36-add-loading-address-to-partners';
import * as phase37 from './phase-37-add-freight-container-rates';
import * as phase38 from './phase-38-add-direct-freight-quotes';
import * as phase39 from './phase-39-add-display-order-to-companies';
import * as phase40 from './phase-40-add-place-of-loading-to-purchase-contracts';
import * as phase41 from './phase-41-add-freight-routes-and-rates';
import * as phase42 from './phase-42-add-shipment-sequence';
import * as phase43 from './phase-43-add-purchase-date-to-purchase-contracts';
import * as phase44 from './phase-44-allow-direct-freight-quotes-without-seller';
import * as phase45 from './phase-45-make-validity-date-nullable';
import * as phase46 from './phase-46-add-freight-required-to-enquiries';
import * as phase47 from './phase-47-transport-enquiry-hides';
import * as phase48 from './phase-48-business-transactions';
import * as phase49 from './phase-49-business-transaction-root-ownership';
import * as phase50 from './phase-50-ports-and-shipping-lines';
import * as phase51 from './phase-51-add-shipment-type-to-purchase-contracts';
import * as phase52 from './phase-52-add-freight-required-to-purchase-contracts';
import * as phase53 from './phase-53-add-manual-ready-override-to-shipments';
import * as phase54 from './phase-54-sync-executed-shipments';
import * as phase55 from './phase-55-add-broker-to-enquiries';
import * as phase56 from './phase-56-add-loading-country-to-purchase-contracts';
import * as phase57 from './phase-57-shipment-execution-loading';
import * as phase58 from './phase-58-stuffing-execution-lifecycle';
import * as phase59 from './phase-59-add-offer-amount-to-enquiries';
import * as phase60 from './phase-60-enquiry-activity-logs';
import * as phase61 from './phase-61-shipment-freight-quotes';
import * as phase62 from './phase-62-add-closure-details-to-enquiries';
import * as phase63 from './phase-63-stock-management-indexes';
import * as phase64 from './phase-64-shipment-route-mapping';
import * as phase65 from './phase-65-add-annual-turnover';
import * as phase66 from './phase-66-add-qty-per-count-to-sales-contract-items';
import * as phase67 from './phase-67-cancel-approved-leave';
import * as phase68 from './phase-68-leave-request-handover-users';
import * as phase69 from './phase-69-add-sales-contract-item-product-details';
import * as phase70 from './phase-70-sales-contract-destination-selection';
import * as phase71 from './phase-71-add-delivery-place-required-to-shipment-types';
import * as phase72 from './phase-72-add-freight-allocation-status-to-shipments';
import * as phase73 from './phase-73-sales-monthly-targets';
import * as phase74 from './phase-74-exchange-rates';
import * as phase75 from './phase-75-backfill-sales-contract-items-quality';
import * as phase76 from './phase-76-shipment-stuffing-weight-precision';
import * as phase77 from './phase-77-sales-contract-type';
import * as phase78 from './phase-78-rbac-bootstrap-indexes';
import * as phase79 from './phase-79-documents-module-rbac';
import * as phase80 from './phase-80-make-product-category-and-country-optional';
import * as phase81 from './phase-81-export-invoice';
import * as phase82 from './phase-82-permission-groups';
import * as phase83 from './phase-83-dynamic-freight-rule-engine';
import * as phase84 from './phase-84-sales-contract-quantity-fields';
import * as phase85 from './phase-85-replace-loading-points-with-transport-details';
import * as phase86 from './phase-86-dynamic-incoterm-sequence';
import * as phase87 from './phase-87-freight-required-default-no';
import * as phase88 from './phase-88-remove-freight-after-stage';
import * as phase89 from './phase-89-optimize-currencies-and-indexes';
import * as phase90 from './phase-90-normalize-truck-capacity';
import * as phase91 from './phase-91-add-charge-date-to-freight-quote-charges';
import * as phase92 from './phase-92-add-payment-term-id-to-freight-quotes';
import * as phase93 from './phase-93-shipment-downtime-records';
import * as phase94 from './phase-94-bank-management';
import * as phase95 from './phase-95-finalization-locking-rbac';
import * as phase96 from './phase-96-one-time-completed-edit';
import * as phase97 from './phase-97-remove-purchase-contract-dates-and-specifications';
import * as phase98 from './phase-98-add-contract-date-to-purchase-contracts';
import * as phase99 from './phase-99-sticky-shipment-cargo-readiness';
import * as phase100 from './phase-100-shipment-cargo-readiness-fields';
import * as phase101 from './phase-101-remove-cargo-availability-operations';
import * as phase102 from './phase-102-restore-shipment-cargo-allocation-permissions';
import * as phase103 from './phase-103-currency-accounts';
import * as phase104 from './phase-104-stuffing-execution-groups';
import * as phase105 from './phase-105-export-commercial-code';
import * as phase106 from './phase-106-sales-contract-bank-details';
import * as phase107 from './phase-107-broker-signature-option';
import * as phase108 from './phase-108-add-city-to-ports';
import * as phase109 from './phase-109-make-dnb-report-fields-nullable';
import * as phase110 from './phase-110-add-extracted-data-to-dnb-reports';
import * as phase111 from './phase-111-enquiry-destination-locations';
import * as phase112 from './phase-112-railway-stations';
import * as phase113 from './phase-113-contract-transport-locations';

export interface MigrationPhase {
  phase: string;
  name: string;
  up: (queryInterface: any) => Promise<void>;
  down: (queryInterface: any) => Promise<void>;
}

/**
 * All migration phases in dependency order.
 * Each phase only depends on tables created in previous phases.
 */
export const ALL_PHASES: MigrationPhase[] = [
  phase01,
  phase02,
  phase03,
  phase04,
  phase05,
  phase06,
  phase07,
  phase08,
  phase09,
  phase10,
  phase11,
  phase13,
  phase15,
  phase19,
  phase17,
  phase25,
  phase26,
  phase27,
  phase28,
  phase29,
  phase30,
  phase31,
  phase32,
  phase33,
  phase34,
  phase35,
  phase36,
  phase37,
  phase38,
  phase39,
  phase40,
  phase41,
  phase42,
  phase43,
  phase44,
  phase45,
  phase46,
  phase47,
  phase48,
  phase49,
  phase50,
  phase51,
  phase52,
  phase53,
  phase54,
  phase55,
  phase56,
  phase57,
  phase58,
  phase59,
  phase60,
  phase61,
  phase62,
  phase63,
  phase64,
  phase65,
  phase66,
  phase67,
  phase68,
  phase69,
  phase70,
  phase71,
  phase72,
  phase73,
  phase74,
  phase75,
  phase76,
  phase77,
  phase78,
  phase79,
  phase80,
  phase81,
  phase82,
  phase83,
  phase84,
  phase85,
  phase86,
  phase87,
  phase88,
  phase89,
  phase90,
  phase91,
  phase92,
  phase93,
  phase94,
  phase95,
  phase96,
  phase97,
  phase98,
  phase99,
  phase100,
  phase101,
  phase102,
  phase103,
  phase104,
  phase105,
  phase106,
  phase107,
  phase108,
  phase109,
  phase110,
  phase111,
  phase112,
  phase113,
];
