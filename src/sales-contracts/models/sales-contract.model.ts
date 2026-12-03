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
  HasMany,
  Unique,
} from 'sequelize-typescript';
import { Partner } from '../../masters/partner/partner.model';
import { Enquiry } from '../../enquiries/models/enquiry.model';
import { User } from '../../users/models/user.model';

import { ShipmentType } from '../../masters/shipment-type/shipment-type.model';
import { PaymentTerm } from '../../masters/payment-term/payment-term.model';
import { SalesContractItem } from './sales-contract-item.model';
import { SalesContractShipment } from './sales-contract-shipment.model';
import { SalesContractDocument } from './sales-contract-document.model';
import { SalesContractDocumentFile } from './sales-contract-document-file.model';
import { Company } from '../../companies/models/company.model';
import { TransportDetail } from '../../enquiries/models/transport-detail.model';
// Forward import to avoid circular dependency issues at runtime
import { PurchaseContract } from '../../purchase-contracts/models/purchase-contract.model';
import { BusinessTransaction } from '../../system/models/business-transaction.model';
import { DomesticBank } from '../../banks/models/domestic-bank.model';

export interface SalesContractBankDetailsSnapshot {
  key?: string;
  bankName: string;
  accountNumber: string;
  accountName?: string;
  swiftCode?: string;
  branch?: string;
  currency?: string;
  selectedDomesticBankId?: number;
  selectedCurrency?: string;
  resolvedNostroBankId?: number | null;
  formattedText?: string;
  bankDetailsText?: string;
  additionalDetails?: string;
  domesticBank?: Record<string, unknown> | null;
  nostroBank?: Record<string, unknown> | null;
  [key: string]: unknown;
}

@Table({
  tableName: 'sales_contracts',
  timestamps: true,
  indexes: [
    { fields: ['status'] },
    { fields: ['contract_number'] },
    { fields: ['buyer_id'] },
    { fields: ['financial_year'] },
  ],
})
export class SalesContract extends BusinessReferenceEntity<SalesContract> {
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

  @ForeignKey(() => Enquiry)
  @AllowNull(true)
  @Column({ field: 'enquiry_id', type: DataType.UUID })
  declare enquiryId: string;

  @BelongsTo(() => Enquiry)
  declare enquiry: Enquiry;

  @Unique
  @AllowNull(false)
  @Column({ field: 'contract_number', type: DataType.STRING(50) })
  declare contractNumber: string;

  @AllowNull(true)
  @Column({ field: 'export_commercial_code', type: DataType.STRING(20) })
  declare exportCommercialCode: string | null;

  @AllowNull(false)
  @Column({ field: 'financial_year', type: DataType.STRING(20) })
  declare financialYear: string;

  @AllowNull(false)
  @Column({ field: 'contract_date', type: DataType.DATEONLY })
  declare contractDate: Date;

  @AllowNull(true)
  @Default('Export')
  @Column({ field: 'contract_type', type: DataType.STRING(50) })
  declare contractType: string;

  @ForeignKey(() => Partner)
  @AllowNull(false)
  @Column({ field: 'buyer_id', type: DataType.INTEGER })
  declare buyerId: number;

  @BelongsTo(() => Partner, 'buyerId')
  declare buyer: Partner;

  @ForeignKey(() => Partner)
  @AllowNull(true)
  @Column({ field: 'seller_id', type: DataType.INTEGER })
  declare sellerId: number;

  @BelongsTo(() => Partner, 'sellerId')
  declare seller: Partner;

  @ForeignKey(() => Partner)
  @AllowNull(true)
  @Column({ field: 'broker_id', type: DataType.INTEGER })
  declare brokerId: number;

  @BelongsTo(() => Partner, 'brokerId')
  declare broker: Partner;

  @Default(false)
  @AllowNull(false)
  @Column({ field: 'broker_signature_required', type: DataType.BOOLEAN })
  declare brokerSignatureRequired: boolean;

  @AllowNull(false)
  @Column({ field: 'currency_code', type: DataType.STRING(10) })
  declare currencyCode: string;

  @Default(0)
  @AllowNull(false)
  @Column({ field: 'total_quantity', type: DataType.DECIMAL(12, 3) })
  declare totalQuantity: number;

  @Default(0)
  @AllowNull(false)
  @Column({ field: 'total_amount', type: DataType.DECIMAL(15, 2) })
  declare totalAmount: number;

  @ForeignKey(() => ShipmentType)
  @AllowNull(false)
  @Column({ field: 'shipment_type_id', type: DataType.INTEGER })
  declare shipmentTypeId: number;

  @BelongsTo(() => ShipmentType)
  declare shipmentType: ShipmentType;

  @ForeignKey(() => PaymentTerm)
  @AllowNull(false)
  @Column({ field: 'payment_term_id', type: DataType.INTEGER })
  declare paymentTermId: number;

  @BelongsTo(() => PaymentTerm)
  declare paymentTerm: PaymentTerm;

  @AllowNull(false)
  @Column({ field: 'origin_country', type: DataType.STRING(150) })
  declare originCountry: string;

  @AllowNull(false)
  @Column({ field: 'destination_country', type: DataType.STRING(150) })
  declare destinationCountry: string;

  @AllowNull(true)
  @Default('select')
  @Column({
    field: 'destination_selection_mode',
    type: DataType.STRING(20),
  })
  declare destinationSelectionMode: string;

  @AllowNull(true)
  @Column({ field: 'enquiry_destination', type: DataType.STRING(500) })
  declare enquiryDestination: string;

  @AllowNull(true)
  @Column({ field: 'port_of_loading', type: DataType.STRING(255) })
  declare portOfLoading: string;

  @AllowNull(true)
  @Column({ field: 'port_of_discharge', type: DataType.STRING(255) })
  declare portOfDischarge: string;

  // Transport Mode Routing fields (Multi-Modal)
  // Replaces portOfLoading/portOfDischarge for new contracts.

  @AllowNull(true)
  @Column({ field: 'origin_location_name', type: DataType.STRING(255) })
  declare originLocationName: string;

  @AllowNull(true)
  @Column({ field: 'origin_station_code', type: DataType.STRING(30) })
  declare originStationCode: string;

  @AllowNull(true)
  @Column({ field: 'destination_location_name', type: DataType.STRING(255) })
  declare destinationLocationName: string;

  @Column({
    type: DataType.VIRTUAL,
    get() {
      if (this.getDataValue('destinationSelectionMode') === 'enquiry') {
        return this.getDataValue('enquiryDestination') || null;
      }
      return (
        this.getDataValue('destinationLocationName') ||
        this.getDataValue('portOfDischarge') ||
        null
      );
    },
  })
  declare deliveryPlace: string;

  @AllowNull(true)
  @Column({ type: DataType.TEXT })
  declare remarks: string;

  // ----------------------------------------------------
  // MULTI-MODAL LOGISTICS (Added 2026-07)
  // ----------------------------------------------------

  @Column({
    field: 'transport_mode',
    type: DataType.STRING(50),
    allowNull: true,
    defaultValue: 'sea',
  })
  declare transportMode: string;

  @Column({
    field: 'container_type',
    type: DataType.STRING(50),
    allowNull: true,
    defaultValue: '40 FT',
  })
  declare containerType: string;

  @Column({
    field: 'tolerance_percentage',
    type: DataType.DECIMAL(5, 2),
    allowNull: true,
    defaultValue: 5,
  })
  declare tolerancePercentage: number;

  @Column({
    field: 'origin_transport_mode',
    type: DataType.STRING(30),
    allowNull: true,
    defaultValue: 'sea',
  })
  declare originTransportMode: string;

  @Column({
    field: 'destination_transport_mode',
    type: DataType.STRING(30),
    allowNull: true,
    defaultValue: 'sea',
  })
  declare destinationTransportMode: string;

  @AllowNull(true)
  @Default([])
  @Column({ type: DataType.JSONB })
  declare terms: string[];

  @AllowNull(true)
  @Default([])
  @Column({ field: 'other_conditions', type: DataType.JSONB })
  declare otherConditions: string[];

  @AllowNull(true)
  @Column({ field: 'dispute_resolution', type: DataType.JSONB })
  declare disputeResolution: any;

  @AllowNull(true)
  @Column({ field: 'force_majeure', type: DataType.JSONB })
  declare forceMajeure: any;

  // Contract Acceptance Fields
  @AllowNull(true)
  @Column({ field: 'seller_company_name', type: DataType.STRING(255) })
  declare sellerCompanyName: string;

  @AllowNull(true)
  @Column({ field: 'seller_authorized_signatory', type: DataType.STRING(255) })
  declare sellerAuthorizedSignatory: string;

  @AllowNull(true)
  @Column({ field: 'seller_signature', type: DataType.TEXT })
  declare sellerSignature: string;

  @AllowNull(true)
  @Column({ field: 'seller_company_seal', type: DataType.TEXT })
  declare sellerCompanySeal: string;

  @AllowNull(true)
  @Column({ field: 'buyer_company_name', type: DataType.STRING(255) })
  declare buyerCompanyName: string;

  @AllowNull(true)
  @Column({ field: 'buyer_authorized_signatory', type: DataType.STRING(255) })
  declare buyerAuthorizedSignatory: string;

  @AllowNull(true)
  @Column({ field: 'buyer_signature', type: DataType.TEXT })
  declare buyerSignature: string;

  @AllowNull(true)
  @Column({ field: 'buyer_company_seal', type: DataType.TEXT })
  declare buyerCompanySeal: string;

  @AllowNull(true)
  @Column({ field: 'print_overrides', type: DataType.JSONB })
  declare printOverrides: any;

  @ForeignKey(() => DomesticBank)
  @AllowNull(true)
  @Column({ field: 'domestic_bank_id', type: DataType.INTEGER })
  declare domesticBankId: number | null;

  @BelongsTo(() => DomesticBank, {
    foreignKey: 'domesticBankId',
    as: 'domesticBank',
  })
  declare domesticBank: DomesticBank;

  @AllowNull(true)
  @Column({ field: 'bank_details', type: DataType.JSONB })
  declare bankDetails: SalesContractBankDetailsSnapshot | null;

  @Default('Draft')
  @AllowNull(false)
  @Column({ type: DataType.STRING(20) })
  declare status: string;

  @ForeignKey(() => User)
  @AllowNull(true)
  @Column({ field: 'created_by', type: DataType.INTEGER })
  declare createdBy: number;

  @BelongsTo(() => User, { foreignKey: 'createdBy', as: 'contractCreator' })
  declare contractCreator: User;

  @AllowNull(true)
  @Column({ field: 'updated_by', type: DataType.INTEGER })
  declare updatedBy: number;

  @CreatedAt
  @Column({ field: 'created_at' })
  declare createdAt: Date;

  @UpdatedAt
  @Column({ field: 'updated_at' })
  declare updatedAt: Date;

  @HasMany(() => SalesContractItem)
  declare items: SalesContractItem[];

  @HasMany(() => SalesContractShipment)
  declare shipments: SalesContractShipment[];

  @HasMany(() => SalesContractDocument)
  declare documents: SalesContractDocument[];

  @HasMany(() => SalesContractDocumentFile)
  declare documentFiles: SalesContractDocumentFile[];

  @HasMany(() => PurchaseContract)
  declare purchaseContracts: PurchaseContract[];

  @HasMany(() => TransportDetail)
  declare transportDetails: TransportDetail[];
}
