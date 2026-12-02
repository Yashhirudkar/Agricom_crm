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
  tableName: 'destination_locations',
  timestamps: true,
  underscored: true,
  indexes: [{ fields: ['country_id', 'city_name'] }],
})
export class DestinationLocation extends Model<DestinationLocation> {
  @PrimaryKey
  @AutoIncrement
  @Column({ type: DataType.INTEGER })
  declare id: number;

  @ForeignKey(() => Country)
  @AllowNull(false)
  @Column({ field: 'country_id', type: DataType.INTEGER })
  declare countryId: number;

  @AllowNull(false)
  @Column({ field: 'city_name', type: DataType.STRING(150) })
  declare cityName: string;

  @AllowNull(true)
  @Column({ field: 'place_name', type: DataType.STRING(150) })
  declare placeName: string | null;

  @CreatedAt
  @Column({ field: 'created_at' })
  declare createdAt: Date;

  @UpdatedAt
  @Column({ field: 'updated_at' })
  declare updatedAt: Date;

  @BelongsTo(() => Country, { foreignKey: 'countryId', as: 'country' })
  declare country: Country;
}
