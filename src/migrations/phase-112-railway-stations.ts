import { QueryInterface, DataTypes } from 'sequelize';

export const phase = '112';
export const name = 'railway-stations';

export async function up(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.createTable(
    'railway_stations',
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false,
      },
      country_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'countries', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      station_name: {
        type: DataTypes.STRING(150),
        allowNull: false,
      },
      station_code: {
        type: DataTypes.STRING(30),
        allowNull: false,
      },
      created_at: {
        type: DataTypes.DATE,
        allowNull: false,
      },
      updated_at: {
        type: DataTypes.DATE,
        allowNull: false,
      },
    },
    { ifNotExists: true } as any,
  );
  await queryInterface.sequelize.query(
    `CREATE UNIQUE INDEX IF NOT EXISTS railway_stations_country_code_idx
     ON railway_stations (country_id, station_code)`,
  );
  await queryInterface.sequelize.query(
    `ALTER TABLE sales_contracts
     ADD COLUMN IF NOT EXISTS origin_station_code VARCHAR(30) NULL`,
  );
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.sequelize.query(
    'ALTER TABLE sales_contracts DROP COLUMN IF EXISTS origin_station_code',
  );
  await queryInterface.sequelize.query('DROP TABLE IF EXISTS railway_stations');
}
