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
  tableName: 'railway_stations',
  timestamps: true,
  underscored: true,
  indexes: [{ unique: true, fields: ['country_id', 'station_code'] }],
})
export class RailwayStation extends Model<RailwayStation> {
  @PrimaryKey
  @AutoIncrement
  @Column({ type: DataType.INTEGER })
  declare id: number;

  @ForeignKey(() => Country)
  @AllowNull(false)
  @Column({ field: 'country_id', type: DataType.INTEGER })
  declare countryId: number;

  @AllowNull(false)
  @Column({ field: 'station_name', type: DataType.STRING(150) })
  declare stationName: string;

  @AllowNull(false)
  @Column({ field: 'station_code', type: DataType.STRING(30) })
  declare stationCode: string;

  @CreatedAt
  @Column({ field: 'created_at' })
  declare createdAt: Date;

  @UpdatedAt
  @Column({ field: 'updated_at' })
  declare updatedAt: Date;

  @BelongsTo(() => Country, { foreignKey: 'countryId', as: 'country' })
  declare country: Country;
}
