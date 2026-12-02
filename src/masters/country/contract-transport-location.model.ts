import {
  Table,
  Column,
  Model,
  DataType,
  PrimaryKey,
  AutoIncrement,
  AllowNull,
  CreatedAt,
  UpdatedAt,
  ForeignKey,
  BelongsTo,
} from 'sequelize-typescript';
import { Country } from './country.model';

@Table({
  tableName: 'contract_transport_locations',
  timestamps: true,
  underscored: true,
  indexes: [{ fields: ['country_id', 'transport_mode'] }],
})
export class ContractTransportLocation extends Model<ContractTransportLocation> {
  @PrimaryKey
  @AutoIncrement
  @Column({ type: DataType.INTEGER })
  declare id: number;

  @ForeignKey(() => Country)
  @AllowNull(false)
  @Column({ field: 'country_id', type: DataType.INTEGER })
  declare countryId: number;

  @AllowNull(false)
  @Column({ field: 'transport_mode', type: DataType.STRING(20) })
  declare transportMode: string;

  @AllowNull(false)
  @Column({ field: 'location_name', type: DataType.STRING(255) })
  declare locationName: string;

  @CreatedAt
  @Column({ field: 'created_at' })
  declare createdAt: Date;

  @UpdatedAt
  @Column({ field: 'updated_at' })
  declare updatedAt: Date;

  @BelongsTo(() => Country, { foreignKey: 'countryId', as: 'country' })
  declare country: Country;
}
