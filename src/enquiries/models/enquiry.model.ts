import { BusinessReferenceEntity } from '../../system/models/business-reference.entity';
import {
  Table,
  Column,
  Model,
  DataType,
  PrimaryKey,
  AllowNull,
  Default,
  CreatedAt,
  UpdatedAt,
  DeletedAt,
  ForeignKey,
  BelongsTo,
  HasOne,
  HasMany,
} from 'sequelize-typescript';
import { PartnerRole } from '../../masters/partner-role/partner-role.model';
import { Partner } from '../../masters/partner/partner.model';
import { Product } from '../../masters/product/product.model';
import { PackingType } from '../../masters/bag-specs/models/packing-type.model';
import { User } from '../../users/models/user.model';
import { EnquiryStatus, EnquiryShipmentMode } from '../enquiry.constants';
import { Logistics } from '../../logistics/models/logistics.model';
import { Company } from '../../companies/models/company.model';
import { TransportDetail } from './transport-detail.model';
import { EnquiryDestination } from './enquiry-destination.model';
import { EnquiryActivityLog } from './enquiry-activity-log.model';
import { BusinessTransaction } from '../../system/models/business-transaction.model';

@Table({
  tableName: 'enquiries',
  timestamps: true,
  paranoid: true,
  indexes: [
    { fields: ['enquiry_no'] },
    { fields: ['partner_role_id'] },
    { fields: ['partner_id'] },
    { fields: ['product_id'] },
    { fields: ['broker_role_id'] },
    { fields: ['broker_id'] },
    { fields: ['status'] },
  ],
})
export class Enquiry extends BusinessReferenceEntity<Enquiry> {
  @ForeignKey(() => Company)
  @AllowNull(true)
  @Column({ field: 'company_id', type: DataType.INTEGER })
  declare companyId: number;

  @BelongsTo(() => Company)
  declare company: Company;

  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column({ type: DataType.UUID })
  declare id: string;

  @ForeignKey(() => BusinessTransaction)
  @AllowNull(true)
  @Column({ field: 'business_transaction_id', type: DataType.BIGINT })
  declare businessTransactionId: number | null;

  @BelongsTo(() => BusinessTransaction)
  declare businessTransaction: BusinessTransaction;

  @AllowNull(false)
  @Column({ field: 'enquiry_no', type: DataType.STRING(50) })
  declare enquiryNo: string;

  @AllowNull(false)
  @Column({ field: 'enquiry_date', type: DataType.DATEONLY })
  declare enquiryDate: Date;

  @ForeignKey(() => PartnerRole)
  @AllowNull(false)
  @Column({ field: 'partner_role_id', type: DataType.INTEGER })
  declare partnerRoleId: number;

  @BelongsTo(() => PartnerRole, {
    foreignKey: 'partnerRoleId',
    as: 'partnerRole',
  })
  declare partnerRole: PartnerRole;

  @ForeignKey(() => Partner)
  @AllowNull(false)
  @Column({ field: 'partner_id', type: DataType.INTEGER })
  declare partnerId: number;

  @BelongsTo(() => Partner, { foreignKey: 'partnerId', as: 'partner' })
  declare partner: Partner;

  @ForeignKey(() => Product)
  @AllowNull(false)
  @Column({ field: 'product_id', type: DataType.INTEGER })
  declare productId: number;

  @BelongsTo(() => Product)
  declare product: Product;

  @ForeignKey(() => PartnerRole)
  @AllowNull(true)
  @Column({ field: 'broker_role_id', type: DataType.INTEGER })
  declare brokerRoleId: number | null;

  @BelongsTo(() => PartnerRole, {
    foreignKey: 'brokerRoleId',
    as: 'brokerRole',
  })
  declare brokerRole: PartnerRole;

  @ForeignKey(() => Partner)
  @AllowNull(true)
  @Column({ field: 'broker_id', type: DataType.INTEGER })
  declare brokerId: number | null;

  @BelongsTo(() => Partner, { foreignKey: 'brokerId', as: 'broker' })
  declare broker: Partner;

  @AllowNull(true)
  @Column({ field: 'origin_country_id', type: DataType.STRING })
  declare originCountryId: string;

  @AllowNull(true)
  @Column({ field: 'shipment_mode', type: DataType.STRING(50) })
  declare shipmentMode: EnquiryShipmentMode;

  @AllowNull(true)
  @Column({ field: 'origin_port', type: DataType.STRING(100) })
  declare originPort: string;

  @AllowNull(true)
  @Column({ field: 'destination_port', type: DataType.STRING(100) })
  declare destinationPort: string;

  @AllowNull(true)
  @Column({ field: 'origin_state', type: DataType.STRING(100) })
  declare originState: string;

  @AllowNull(true)
  @Column({ field: 'origin_city', type: DataType.STRING(100) })
  declare originCity: string;

  @AllowNull(true)
  @Column({ field: 'destination_country', type: DataType.STRING(100) })
  declare destinationCountry: string;

  @AllowNull(true)
  @Column({ field: 'destination_state', type: DataType.STRING(100) })
  declare destinationState: string;

  @AllowNull(true)
  @Column({ field: 'destination_city', type: DataType.STRING(100) })
  declare destinationCity: string;

  @AllowNull(true)
  @Column({ field: 'destination_place', type: DataType.STRING(100) })
  declare destinationPlace: string;

  @AllowNull(true)
  @Column({ field: 'origin_zip_code', type: DataType.STRING(20) })
  declare originZipCode: string;

  @AllowNull(true)
  @Column({ field: 'destination_zip_code', type: DataType.STRING(20) })
  declare destinationZipCode: string;

  @AllowNull(true)
  @Column({ field: 'origin_station_code', type: DataType.STRING(20) })
  declare originStationCode: string;

  @AllowNull(true)
  @Column({ field: 'destination_station_code', type: DataType.STRING(20) })
  declare destinationStationCode: string;

  @AllowNull(true)
  @Column({ field: 'bid_currency', type: DataType.STRING(10) })
  declare bidCurrency: string;

  @AllowNull(true)
  @Column({ type: DataType.STRING(50) })
  declare purity: string;

  @ForeignKey(() => PackingType)
  @AllowNull(true)
  @Column({ field: 'packing_type_id', type: DataType.INTEGER })
  declare packingTypeId: number;

  @BelongsTo(() => PackingType)
  declare packingType: PackingType;

  /**
   * @deprecated Use destinationPort instead. Kept for legacy contract conversion logic.
   */
  @Column({
    type: DataType.STRING,
    allowNull: true,
    field: 'pod_port',
  })
  podPort?: string; // Linked to sea-ports logic in service

  @AllowNull(true)
  @Column({ field: 'shipment_type', type: DataType.STRING(50) })
  declare shipmentType: string;

  @AllowNull(true)
  @Column({ type: DataType.DECIMAL(15, 4) })
  declare quantity: number;

  @AllowNull(true)
  @Column({ field: 'shipment_date', type: DataType.DATEONLY })
  declare shipmentDate: Date;

  @AllowNull(true)
  @Column({ field: 'buying_interest', type: DataType.DECIMAL(15, 4) })
  declare buyingInterest: number;

  @AllowNull(true)
  @Column({ field: 'offer_amount', type: DataType.INTEGER })
  declare offerAmount: number | null;

  @AllowNull(true)
  @Column({ field: 'partner_annual_turnover', type: DataType.DECIMAL(18, 2) })
  declare partnerAnnualTurnover: number | null;

  @AllowNull(false)
  @Default(true)
  @Column({ field: 'potential_enquiry', type: DataType.BOOLEAN })
  declare potentialEnquiry: boolean;

  @AllowNull(false)
  @Default('TARGET')
  @Column({ field: 'bid_type', type: DataType.STRING(20) })
  declare bidType: string;

  @AllowNull(true)
  @Column({ type: DataType.TEXT })
  declare note: string;

  @AllowNull(false)
  @Default(EnquiryStatus.NEW)
  @Column({ type: DataType.STRING(50) })
  declare status: string;

  @AllowNull(true)
  @Column({ field: 'closure_reason', type: DataType.STRING(255) })
  declare closureReason: string | null;

  @AllowNull(true)
  @Column({ field: 'closure_remark', type: DataType.TEXT })
  declare closureRemark: string | null;

  @ForeignKey(() => User)
  @AllowNull(true)
  @Column({ field: 'closed_by', type: DataType.INTEGER })
  declare closedBy: number | null;

  @BelongsTo(() => User, {
    foreignKey: 'closedBy',
    as: 'closedByUser',
    onDelete: 'SET NULL',
  })
  declare closedByUser: User;

  @AllowNull(true)
  @Column({ field: 'closed_at', type: DataType.DATE })
  declare closedAt: Date | null;

  @AllowNull(false)
  @Default(false)
  @Column({ field: 'freight_required', type: DataType.BOOLEAN })
  declare freightRequired: boolean;

  @AllowNull(true)
  @Column({ field: 'freight_amount', type: DataType.DECIMAL(15, 4) })
  declare freightAmount: number | null;

  @AllowNull(true)
  @Column({ field: 'freight_currency', type: DataType.STRING(10) })
  declare freightCurrency: string | null;

  @AllowNull(true)
  @Column({ field: 'container_count', type: DataType.INTEGER })
  declare containerCount: number | null;

  @AllowNull(true)
  @Column({ field: 'truck_count', type: DataType.INTEGER })
  declare truckCount: number | null;

  @AllowNull(true)
  @Column({ field: 'wagon_count', type: DataType.INTEGER })
  declare wagonCount: number | null;

  @AllowNull(true)
  @Column({ field: 'vessel_count', type: DataType.INTEGER })
  declare vesselCount: number | null;

  @AllowNull(false)
  @Default(false)
  @Column({ field: 'freight_confirmation_viewed', type: DataType.BOOLEAN })
  declare freightConfirmationViewed: boolean;

  @ForeignKey(() => User)
  @AllowNull(true)
  @Column({ field: 'created_by', type: DataType.INTEGER })
  declare createdBy: number;

  @BelongsTo(() => User, { foreignKey: 'createdBy', onDelete: 'CASCADE' })
  declare creator: User;

  @ForeignKey(() => User)
  @AllowNull(true)
  @Column({ field: 'updated_by', type: DataType.INTEGER })
  declare updatedBy: number;

  @BelongsTo(() => User, { foreignKey: 'updatedBy', onDelete: 'CASCADE' })
  declare updater: User;

  @CreatedAt
  @Column({ field: 'created_at' })
  declare createdAt: Date;

  @UpdatedAt
  @Column({ field: 'updated_at' })
  declare updatedAt: Date;

  @DeletedAt
  @Column({ field: 'deleted_at' })
  declare deletedAt: Date;

  @HasOne(() => Logistics)
  declare logistics: Logistics;

  @HasMany(() => TransportDetail)
  declare transportDetails: TransportDetail[];

  @HasMany(() => EnquiryDestination)
  declare destinations: EnquiryDestination[];

  @HasMany(() => EnquiryActivityLog)
  declare activityLogs: EnquiryActivityLog[];

  declare purchaseContract?: any;
}
