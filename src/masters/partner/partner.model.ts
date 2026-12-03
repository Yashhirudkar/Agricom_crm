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
  Index,
  ForeignKey,
  BelongsTo,
  HasMany,
  BelongsToMany,
} from 'sequelize-typescript';
import { PartnerRole } from '../partner-role/partner-role.model';
import { PartnerContact } from './partner-contact.model';
import { Product } from '../product/product.model';
import { Company } from '../../companies/models/company.model';
import { PartnerProduct } from './partner-product.model';
import { PartnerFollowUp } from './partner-followup.model';
import { PartnerDnbReport } from './partner-dnb-report.model';
import { HasOne } from 'sequelize-typescript';

@Table({
  tableName: 'partners',
  timestamps: true,
  indexes: [
    { fields: ['entity_name'] },
    { fields: ['partner_role_id'] },
    { fields: ['country'] },
    { fields: ['is_active'] },
  ],
})
export class Partner extends Model<Partner> {
  @ForeignKey(() => Company)
  @AllowNull(true)
  @Column({ field: 'company_id', type: DataType.INTEGER })
  declare companyId: number;

  @BelongsTo(() => Company)
  declare company: Company;

  @ForeignKey(() => Company)
  @AllowNull(true)
  @Column({ field: 'linked_company_id', type: DataType.INTEGER })
  declare linkedCompanyId: number | null;

  @BelongsTo(() => Company, {
    foreignKey: 'linkedCompanyId',
    as: 'linkedCompany',
  })
  declare linkedCompany: Company;

  @PrimaryKey
  @AutoIncrement
  @Column({ type: DataType.INTEGER })
  declare id: number;

  @AllowNull(false)
  @Column({ field: 'entity_name', type: DataType.STRING(200) })
  declare entityName: string;

  @ForeignKey(() => PartnerRole)
  @AllowNull(false)
  @Column({ field: 'partner_role_id', type: DataType.INTEGER })
  declare partnerRoleId: number;

  @BelongsTo(() => PartnerRole)
  declare partnerRole: PartnerRole;

  @AllowNull(false)
  @Column({ field: 'country', type: DataType.STRING(150) })
  declare country: string;

  @AllowNull(true)
  @Column({ field: 'year_of_establishment', type: DataType.INTEGER })
  declare yearOfEstablishment: number;

  @HasMany(() => PartnerContact, { onDelete: 'CASCADE', hooks: true })
  declare contacts: PartnerContact[];

  @HasMany(() => PartnerFollowUp, { onDelete: 'CASCADE', hooks: true })
  declare followUps: PartnerFollowUp[];

  @HasMany(() => PartnerDnbReport, {
    foreignKey: 'partnerId',
    as: 'dnbReports',
  })
  declare dnbReports: PartnerDnbReport[];

  @HasOne(() => PartnerDnbReport, {
    foreignKey: 'partnerId',
    scope: { is_latest: true },
    as: 'latestDnbReport',
  })
  declare latestDnbReport: PartnerDnbReport;

  @BelongsToMany(() => Product, {
    through: () => PartnerProduct,
    onDelete: 'CASCADE',
    hooks: true,
  })
  declare products: Product[];

  @AllowNull(true)
  @Column({ type: DataType.STRING(1000) })
  declare address: string;

  @AllowNull(true)
  @Column({ field: 'loading_address', type: DataType.STRING(1000) })
  declare loadingAddress: string;

  @AllowNull(true)
  @Column({ type: DataType.STRING(100) })
  declare city: string;

  @AllowNull(true)
  @Column({ type: DataType.STRING(300) })
  declare website: string;

  @AllowNull(true)
  @Column({ field: 'contact_email', type: DataType.STRING(255) })
  declare contactEmail: string;

  @AllowNull(true)
  @Column({ field: 'tax_id', type: DataType.STRING(50) })
  declare taxId: string;

  @AllowNull(true)
  @Column({ field: 'pan_no', type: DataType.STRING(50) })
  declare panNo: string;

  @AllowNull(true)
  @Column({ field: 'inn_no', type: DataType.STRING(50) })
  declare innNo: string;

  @AllowNull(true)
  @Column({ field: 'financial_status', type: DataType.STRING(100) })
  declare financialStatus: string;

  @AllowNull(true)
  @Column({ field: 'annual_turnover', type: DataType.DECIMAL(18, 2) })
  declare annualTurnover: number | null;

  @Default(true)
  @AllowNull(false)
  @Column({ field: 'is_active', type: DataType.BOOLEAN })
  declare isActive: boolean;

  @AllowNull(true)
  @Column({ field: 'product_notes', type: DataType.TEXT })
  declare productNotes: string;

  @CreatedAt
  @Column({ field: 'created_at' })
  declare createdAt: Date;

  @UpdatedAt
  @Column({ field: 'updated_at' })
  declare updatedAt: Date;
}
