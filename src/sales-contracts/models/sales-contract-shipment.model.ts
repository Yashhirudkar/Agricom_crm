import { BusinessReferenceEntity } from '../../system/models/business-reference.entity';
import {
  Table,
  Column,
  Model,
  DataType,
  PrimaryKey,
  AutoIncrement,
  AllowNull,
  Default,
  CreatedAt,
  UpdatedAt,
  ForeignKey,
  BelongsTo,
  HasOne,
  HasMany,
} from 'sequelize-typescript';
import { SalesContract } from './sales-contract.model';
import { Logistics } from '../../logistics/models/logistics.model';
import { FreightQuote } from '../../logistics/models/freight-quote.model';
import { Company } from '../../companies/models/company.model';
import { BusinessTransaction } from '../../system/models/business-transaction.model';
import { User } from '../../users/models/user.model';
import { ShipmentStuffing } from './shipment-stuffing.model';
import { StuffingExecutionGroupItem } from './stuffing-execution-group-item.model';

@Table({
  tableName: 'sales_contract_shipments',
  timestamps: true,
})
export class SalesContractShipment extends BusinessReferenceEntity<SalesContractShipment> {
  @ForeignKey(() => Company)
  @AllowNull(true)
  @Column({ field: 'company_id', type: DataType.INTEGER })
  declare companyId: number;

  @BelongsTo(() => Company)
  declare company: Company;

  @PrimaryKey
  @AutoIncrement
  @Column({ type: DataType.INTEGER })
  declare id: number;

  @ForeignKey(() => BusinessTransaction)
  @AllowNull(true)
  @Column({ field: 'business_transaction_id', type: DataType.BIGINT })
  declare businessTransactionId: number | null;

  @BelongsTo(() => BusinessTransaction)
  declare businessTransaction: BusinessTransaction;

  @ForeignKey(() => Logistics)
  @AllowNull(true)
  @Column({ field: 'logistics_id', type: DataType.INTEGER })
  declare logisticsId: number;

  @BelongsTo(() => Logistics)
  declare logistics: Logistics;

  @ForeignKey(() => FreightQuote)
  @AllowNull(true)
  @Column({ field: 'selected_freight_id', type: DataType.INTEGER })
  declare selectedFreightId: number | null;

  @BelongsTo(() => FreightQuote, {
    foreignKey: 'selectedFreightId',
    constraints: false,
  })
  declare selectedFreight: FreightQuote;

  @ForeignKey(() => SalesContract)
  @AllowNull(false)
  @Column({ field: 'sales_contract_id', type: DataType.INTEGER })
  declare salesContractId: number;

  @BelongsTo(() => SalesContract)
  declare salesContract: SalesContract;

  @AllowNull(false)
  @Column({ field: 'shipment_date', type: DataType.DATEONLY })
  declare shipmentDate: Date;

  @Default(0)
  @AllowNull(false)
  @Column({ type: DataType.DECIMAL(12, 3) })
  declare quantity: number;

  @AllowNull(true)
  @Column({ field: 'no_of_containers', type: DataType.INTEGER })
  declare noOfContainers: number;

  @AllowNull(true)
  @Column({ field: 'rate_per_mt', type: DataType.DECIMAL(12, 2) })
  declare ratePerMt: number;

  @AllowNull(true)
  @Column({ field: 'purchase_rate', type: DataType.DECIMAL(12, 2) })
  declare purchaseRate: number;

  @AllowNull(true)
  @Column({ field: 'forex', type: DataType.DECIMAL(12, 2) })
  declare forex: number;

  @AllowNull(true)
  @Column({ field: 'freight', type: DataType.DECIMAL(12, 2) })
  declare freight: number;

  @AllowNull(true)
  @Column({ field: 'freight_allocation_status', type: DataType.STRING(50) })
  declare freightAllocationStatus: string | null;

  @Default(false)
  @AllowNull(true)
  @Column({ field: 'freight_required', type: DataType.BOOLEAN })
  declare freightRequired: boolean | null;

  @AllowNull(true)
  @Column({ field: 'cargo_ready_confirmed', type: DataType.BOOLEAN })
  declare cargoReadyConfirmed: boolean | null;

  @AllowNull(true)
  @Column({ field: 'cargo_ready_date', type: DataType.DATEONLY })
  declare cargoReadyDate: string | null;

  @AllowNull(true)
  @Column({ field: 'freight_currency', type: DataType.STRING(10) })
  declare freightCurrency: string | null;

  @AllowNull(true)
  @Column({ field: 'freight_description', type: DataType.STRING(500) })
  declare freightDescription: string | null;

  @AllowNull(true)
  @Column({ type: DataType.STRING(500) })
  declare remarks: string;

  @AllowNull(true)
  @Column({ field: 'shipment_reference', type: DataType.STRING(100) })
  declare shipmentReference: string;

  @AllowNull(false)
  @Default(1)
  @Column({ field: 'shipment_no', type: DataType.INTEGER })
  declare shipmentNo: number;

  @AllowNull(false)
  @Default('Scheduled')
  @Column({ type: DataType.STRING(50) })
  declare status: string;

  @AllowNull(true)
  @Column({ type: DataType.STRING(255) })
  declare origin: string;

  @AllowNull(true)
  @Column({ type: DataType.STRING(255) })
  declare destination: string;

  @AllowNull(true)
  @Column({ field: 'execution_status', type: DataType.STRING(50) })
  declare executionStatus: string | null;

  @CreatedAt
  @Column({ field: 'created_at' })
  declare createdAt: Date;

  @UpdatedAt
  @Column({ field: 'updated_at' })
  declare updatedAt: Date;

  @AllowNull(true)
  @Column({ field: 'shipment_sequence', type: DataType.INTEGER })
  declare shipmentSequence: number;

  @AllowNull(true)
  @Column({ field: 'manual_ready_override', type: DataType.BOOLEAN })
  declare manualReadyOverride: boolean | null;

  @ForeignKey(() => User)
  @AllowNull(true)
  @Column({ field: 'manual_ready_by', type: DataType.INTEGER })
  declare manualReadyBy: number | null;

  @BelongsTo(() => User, 'manualReadyBy')
  declare manualReadyByUser: User;

  @AllowNull(true)
  @Column({ field: 'manual_ready_at', type: DataType.DATE })
  declare manualReadyAt: Date | null;

  @AllowNull(true)
  @Column({ field: 'manual_ready_reason', type: DataType.TEXT })
  declare manualReadyReason: string | null;

  @HasOne(() => ShipmentStuffing)
  declare stuffingExecution: ShipmentStuffing;

  @HasOne(() => StuffingExecutionGroupItem, 'shipmentId')
  declare stuffingGroupItem: StuffingExecutionGroupItem;

  @HasMany(() => FreightQuote, { foreignKey: 'shipmentId', constraints: false })
  declare freightQuotes: FreightQuote[];
}
