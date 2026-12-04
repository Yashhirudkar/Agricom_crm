// Freight Quote Details Model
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
  DeletedAt,
  ForeignKey,
  BelongsTo,
  HasMany,
  BeforeSave,
} from 'sequelize-typescript';
import { normalizeTruckCapacity } from '../../common/utils/truck-capacity.util';
import { Logistics } from './logistics.model';
import { LogisticsRoute } from './logistics-route.model';
import { Partner } from '../../masters/partner/partner.model';
import { FreightQuoteCharge } from './freight-quote-charge.model';
import { Company } from '../../companies/models/company.model';
import { FreightQuoteContainerRate } from './freight-quote-container-rate.model';
import { Product } from '../../masters/product/product.model';
import { FreightRoute } from './freight-route.model';
import { BusinessTransaction } from '../../system/models/business-transaction.model';
import { SalesContractShipment } from '../../sales-contracts/models/sales-contract-shipment.model';
import { PurchaseContract } from '../../purchase-contracts/models/purchase-contract.model';
import { PaymentTerm } from '../../masters/payment-term/payment-term.model';

@Table({
  tableName: 'freight_quotes',
  timestamps: true,
  paranoid: true,
})
export class FreightQuote extends BusinessReferenceEntity<FreightQuote> {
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

  @AllowNull(false)
  @Column({ field: 'quote_number', type: DataType.STRING(50) })
  declare quoteNumber: string;

  @ForeignKey(() => Logistics)
  @AllowNull(true)
  @Column({ field: 'logistics_id', type: DataType.INTEGER })
  declare logisticsId: number;

  @BelongsTo(() => Logistics, { foreignKey: 'logisticsId', constraints: false })
  declare logistics: Logistics;

  @ForeignKey(() => SalesContractShipment)
  @AllowNull(true)
  @Column({ field: 'shipment_id', type: DataType.INTEGER })
  declare shipmentId: number | null;

  @BelongsTo(() => SalesContractShipment, {
    foreignKey: 'shipmentId',
    constraints: false,
  })
  declare shipment: SalesContractShipment;

  @ForeignKey(() => PurchaseContract)
  @AllowNull(true)
  @Column({ field: 'purchase_contract_id', type: DataType.INTEGER })
  declare purchaseContractId: number | null;

  @BelongsTo(() => PurchaseContract, {
    foreignKey: 'purchaseContractId',
    constraints: false,
  })
  declare purchaseContract: PurchaseContract;

  @AllowNull(false)
  @Default(false)
  @Column({ field: 'is_direct', type: DataType.BOOLEAN })
  declare isDirect: boolean;

  @ForeignKey(() => Product)
  @AllowNull(true)
  @Column({ field: 'product_id', type: DataType.INTEGER })
  declare productId: number;

  @BelongsTo(() => Product, 'productId')
  declare product: Product;

  @AllowNull(true)
  @Column({ field: 'origin', type: DataType.STRING(255) })
  declare origin: string;

  get loadingPoint(): string {
    return this.getDataValue('origin');
  }
  set loadingPoint(val: string) {
    this.setDataValue('origin', val);
  }

  @AllowNull(true)
  @Column({ type: DataType.STRING(255) })
  declare destination: string;

  @AllowNull(false)
  @Column({ field: 'quote_date', type: DataType.DATEONLY })
  declare quoteDate: Date;

  @ForeignKey(() => Partner)
  @AllowNull(true)
  @Column({ field: 'seller_id', type: DataType.INTEGER })
  declare sellerId: number;

  @BelongsTo(() => Partner, 'sellerId')
  declare seller: Partner;

  @AllowNull(true)
  @Column({ field: 'carrier_reference_no', type: DataType.STRING(100) })
  declare carrierReferenceNo: string;

  @AllowNull(true)
  @Column({ field: 'vehicle_type', type: DataType.STRING(50) })
  declare vehicleType: string;

  @AllowNull(true)
  @Column({ field: 'container_type', type: DataType.STRING(50) })
  declare containerType: string;

  @AllowNull(true)
  @Column({ field: 'truck_type', type: DataType.STRING(50) })
  declare truckType: string;

  @AllowNull(true)
  @Column({
    field: 'truck_capacity',
    type: DataType.STRING(50),
    get() {
      const val = this.getDataValue('truckCapacity');
      return normalizeTruckCapacity(val);
    },
    set(val: string | null | undefined) {
      this.setDataValue('truckCapacity', normalizeTruckCapacity(val));
    },
  })
  declare truckCapacity: string;

  @BeforeSave
  static normalizeTruckCapacityHook(instance: FreightQuote) {
    if (instance.truckCapacity) {
      instance.truckCapacity = normalizeTruckCapacity(instance.truckCapacity);
    }
  }

  @AllowNull(true)
  @Column({ field: 'wagon_type', type: DataType.STRING(50) })
  declare wagonType: string;

  @AllowNull(true)
  @Column({ field: 'wagon_capacity', type: DataType.STRING(50) })
  declare wagonCapacity: string;

  @AllowNull(true)
  @Column({ field: 'shipping_line', type: DataType.STRING(150) })
  declare shippingLine: string;

  @AllowNull(true)
  @Column({ field: 'contact_person', type: DataType.STRING(100) })
  declare contactPerson: string;

  @AllowNull(true)
  @Column({ field: 'contact_number', type: DataType.STRING(50) })
  declare contactNumber: string;

  @AllowNull(true)
  @Column({ field: 'freight_amount', type: DataType.DECIMAL(15, 4) })
  declare freightAmount: number;

  @AllowNull(false)
  @Default('INR')
  @Column({ type: DataType.STRING(10) })
  declare currency: string;

  @AllowNull(true)
  @Default(0)
  @Column({ field: 'fuel_charges', type: DataType.DECIMAL(15, 4) })
  declare fuelCharges: number;

  @AllowNull(true)
  @Default(0)
  @Column({ field: 'additional_charges', type: DataType.DECIMAL(15, 4) })
  declare additionalCharges: number;

  @AllowNull(true)
  @Default(0)
  @Column({ field: 'transit_days', type: DataType.INTEGER })
  declare transitDays: number;

  @AllowNull(true)
  @Column({ field: 'validity_date', type: DataType.DATEONLY })
  declare validityDate: Date;

  @AllowNull(true)
  @Column({ field: 'payment_terms', type: DataType.STRING(255) })
  declare paymentTerms: string;

  @ForeignKey(() => PaymentTerm)
  @AllowNull(true)
  @Column({ field: 'payment_term_id', type: DataType.INTEGER })
  declare paymentTermId: number;

  @BelongsTo(() => PaymentTerm)
  declare paymentTerm: PaymentTerm;

  @AllowNull(true)
  @Column({ type: DataType.TEXT })
  declare remarks: string;

  @AllowNull(false)
  @Default(false)
  @Column({ field: 'is_preferred', type: DataType.BOOLEAN })
  declare isPreferred: boolean;

  @AllowNull(false)
  @Default(false)
  @Column({ field: 'is_auto_preferred', type: DataType.BOOLEAN })
  declare isAutoPreferred: boolean;

  @AllowNull(false)
  @Default(false)
  @Column({ field: 'is_rejected', type: DataType.BOOLEAN })
  declare isRejected: boolean;

  @AllowNull(false)
  @Default(1)
  @Column({ type: DataType.INTEGER })
  declare version: number;

  @AllowNull(true)
  @Column({ type: DataType.STRING(100) })
  declare pol: string;

  @AllowNull(true)
  @Column({ type: DataType.STRING(100) })
  declare pod: string;

  @AllowNull(true)
  @Column({ type: DataType.DATE })
  declare etd: Date;

  @AllowNull(true)
  @Column({ type: DataType.DATE })
  declare eta: Date;

  @AllowNull(true)
  @Column({ field: 'free_days', type: DataType.INTEGER })
  declare freeDays: number;

  @AllowNull(true)
  @Column({ field: 'cutoff_date', type: DataType.DATE })
  declare cutoffDate: Date;

  @AllowNull(true)
  @Column({ type: DataType.STRING(100) })
  declare vessel: string;

  @AllowNull(true)
  @Column({ type: DataType.STRING(50) })
  declare voyage: string;

  @AllowNull(true)
  @Column({ field: 'container_size', type: DataType.STRING(50) })
  declare containerSize: string;

  @AllowNull(true)
  @Column({ field: 'created_by', type: DataType.INTEGER })
  declare createdBy: number;

  @Default(false)
  @AllowNull(false)
  @Column({ field: 'one_time_completed_edit_used', type: DataType.BOOLEAN })
  declare oneTimeCompletedEditUsed: boolean;

  @AllowNull(true)
  @Column({ field: 'one_time_completed_edit_by', type: DataType.INTEGER })
  declare oneTimeCompletedEditBy: number | null;

  @AllowNull(true)
  @Column({ field: 'one_time_completed_edit_at', type: DataType.DATE })
  declare oneTimeCompletedEditAt: Date | null;

  @AllowNull(true)
  @Column({ field: 'updated_by', type: DataType.INTEGER })
  declare updatedBy: number;

  @CreatedAt
  @Column({ field: 'created_at' })
  declare createdAt: Date;

  @UpdatedAt
  @Column({ field: 'updated_at' })
  declare updatedAt: Date;

  @DeletedAt
  @Column({ field: 'deleted_at' })
  declare deletedAt: Date;

  @ForeignKey(() => LogisticsRoute)
  @AllowNull(true)
  @Column({ field: 'route_id', type: DataType.INTEGER })
  declare routeId: number;

  @BelongsTo(() => LogisticsRoute, 'routeId')
  declare routeRel: LogisticsRoute;

  @HasMany(() => FreightQuoteCharge, 'quoteId')
  declare charges: FreightQuoteCharge[];

  @HasMany(() => FreightQuoteContainerRate, 'quoteId')
  declare containerRates: FreightQuoteContainerRate[];

  @HasMany(() => FreightRoute, 'quoteId')
  declare freightRoutes: FreightRoute[];

  // Runtime total amount getter (combining freight, fuel, and additional charges)
  get totalAmount(): number {
    return (
      Number(this.freightAmount || 0) +
      Number(this.fuelCharges || 0) +
      Number(this.additionalCharges || 0)
    );
  }

  @AllowNull(true)
  @Column({ field: 'shipment_sequence', type: DataType.INTEGER })
  declare shipmentSequence: number;
}
