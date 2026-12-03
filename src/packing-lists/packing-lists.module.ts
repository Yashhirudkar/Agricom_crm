import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { PackingList } from './models/packing-list.model';
import { PackingListSequence } from './models/packing-list-sequence.model';
import { PackingListStuffingGroup } from './models/packing-list-stuffing-group.model';
import { PackingListsController } from './packing-lists.controller';
import { PackingListsService } from './services/packing-lists.service';
import { PackingListNumberService } from './services/packing-list-number.service';
import { ExportInvoicesModule } from '../export-invoices/export-invoices.module';

import { SalesContractShipment } from '../sales-contracts/models/sales-contract-shipment.model';
import { SalesContract } from '../sales-contracts/models/sales-contract.model';
import { ShipmentStuffing } from '../sales-contracts/models/shipment-stuffing.model';
import { StuffingExecutionGroup } from '../sales-contracts/models/stuffing-execution-group.model';
import { StuffingExecutionGroupItem } from '../sales-contracts/models/stuffing-execution-group-item.model';
import { PurchaseContract } from '../purchase-contracts/models/purchase-contract.model';
import { BusinessTransaction } from '../system/models/business-transaction.model';
import { RbacModule } from '../rbac/modules/rbac.module';

@Module({
  imports: [
    SequelizeModule.forFeature([
      PackingList,
      PackingListSequence,
      PackingListStuffingGroup,
      SalesContractShipment,
      SalesContract,
      ShipmentStuffing,
      StuffingExecutionGroup,
      StuffingExecutionGroupItem,
      PurchaseContract,
      BusinessTransaction,
    ]),
    ExportInvoicesModule,
    RbacModule,
  ],
  controllers: [PackingListsController],
  providers: [PackingListsService, PackingListNumberService],
  exports: [PackingListsService, PackingListNumberService],
})
export class PackingListsModule {}
