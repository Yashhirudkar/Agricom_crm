import * as phase01 from './phase-01-core';
import * as phase02 from './phase-02-hrms';
import * as phase03 from './phase-03-attendance-leaves';
import * as phase04 from './phase-04-masters';
import * as phase05 from './phase-05-partners';
import * as phase06 from './phase-06-enquiries-followups-others';
import * as phase07 from './phase-07-sales';
import * as phase08 from './phase-08-shipments';
import * as phase09 from './phase-09-tasks';
import * as phase10 from './phase-10-chat';
import * as phase11 from './phase-11-purchase-contracts';
import * as phase12 from './phase-12-quotations';
import * as phase13 from './phase-13-monthly-stock-summary';
import * as phase14 from './phase-14-logistics';
import * as phase15 from './phase-15-cargo-availability';
import * as phase16 from './phase-16-custom-locations';
import * as phase17 from './phase-17-notification-logs';
import * as phase18 from './phase-18-company-settings';
import * as phase19 from './phase-19-enterprise-multi-tenant';
import * as phase20 from './phase-20-combined-migrations';
import * as phase21 from './phase-21-partners';
import * as phase22 from './phase-22-freight-and-logistics';
import * as phase23 from './phase-23-business-transactions';
import * as phase24 from './phase-24-shipment-execution';
import * as phase25 from './phase-25-ports-and-shipping-lines';
import * as phase26 from './phase-26-stock-management-indexes';
import * as phase27 from './phase-27-exchange-rates';
import * as phase28 from './phase-28-rbac-and-permissions';
import * as phase29 from './phase-29-export-invoices';
import * as phase30 from './phase-30-bank-accounts';
import * as phase31 from './phase-31-finalization-locking-rbac';
import * as phase32 from './phase-32-one-time-completed-edit';
import * as phase33 from './phase-33-shipment-cargo-lifecycle';
import * as phase34 from './phase-34-enquiry-confirm-freight';
import * as phase35 from './phase-35-freight-confirmation-viewed';
import * as phase36 from './phase-36-seller-company-domestic-bank-links';
import * as phase37 from './phase-37-three-decimal-quantities';
import * as phase38 from './phase-38-packing-lists';
import * as phase39 from './phase-39-shipment-selected-freight';
import * as phase40 from './phase-40-structured-transport-destination';
import * as phase41 from './phase-41-equipment-option-deduplication';

export interface MigrationPhase {
  phase: string;
  name: string;
  up: (queryInterface: any) => Promise<void>;
  down: (queryInterface: any) => Promise<void>;
}

/**
 * Consolidated feature migrations in dependency order.
 * The enquiry schema precedes sales data backfills; monthly stock precedes freight seeding.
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
  phase12,
  phase13,
  phase14,
  phase15,
  phase16,
  phase17,
  phase18,
  phase19,
  phase20,
  phase21,
  phase22,
  phase23,
  phase24,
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
];
