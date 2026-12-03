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
} from 'sequelize-typescript';
import { PackingList } from './packing-list.model';
import { StuffingExecutionGroup } from '../../sales-contracts/models/stuffing-execution-group.model';

@Table({
  tableName: 'packing_list_stuffing_groups',
  timestamps: true,
  indexes: [
    { fields: ['packing_list_id'], unique: true },
    { fields: ['stuffing_group_id'] },
  ],
})
export class PackingListStuffingGroup extends Model<PackingListStuffingGroup> {
  @PrimaryKey
  @AutoIncrement
  @Column({ type: DataType.INTEGER })
  declare id: number;

  @ForeignKey(() => PackingList)
  @AllowNull(false)
  @Column({ field: 'packing_list_id', type: DataType.INTEGER, unique: true })
  declare packingListId: number;

  @BelongsTo(() => PackingList, 'packingListId')
  declare packingList: PackingList;

  @ForeignKey(() => StuffingExecutionGroup)
  @AllowNull(true)
  @Column({ field: 'stuffing_group_id', type: DataType.INTEGER })
  declare stuffingGroupId: number | null;

  @BelongsTo(() => StuffingExecutionGroup, 'stuffingGroupId')
  declare stuffingGroup: StuffingExecutionGroup;

  @Default([])
  @AllowNull(false)
  @Column({ field: 'shipment_ids', type: DataType.JSONB })
  declare shipmentIds: number[];

  @CreatedAt
  @Column({ field: 'created_at' })
  declare createdAt: Date;

  @UpdatedAt
  @Column({ field: 'updated_at' })
  declare updatedAt: Date;
}
