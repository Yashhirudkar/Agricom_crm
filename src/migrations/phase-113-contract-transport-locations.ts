import { QueryInterface, DataTypes } from 'sequelize';

export const phase = '113';
export const name = 'contract-transport-locations';

export async function up(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.createTable(
    'contract_transport_locations',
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
      transport_mode: {
        type: DataTypes.STRING(20),
        allowNull: false,
      },
      location_name: {
        type: DataTypes.STRING(255),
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
    `CREATE INDEX IF NOT EXISTS contract_transport_locations_country_mode_idx
     ON contract_transport_locations (country_id, transport_mode)`,
  );
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.sequelize.query(
    'DROP TABLE IF EXISTS contract_transport_locations',
  );
}
