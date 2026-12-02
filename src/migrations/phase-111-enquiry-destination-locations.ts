import { QueryInterface, DataTypes } from 'sequelize';

export const phase = '111';
export const name = 'enquiry-destination-locations';

export async function up(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.createTable(
    'destination_locations',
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
      city_name: {
        type: DataTypes.STRING(150),
        allowNull: false,
      },
      place_name: {
        type: DataTypes.STRING(150),
        allowNull: true,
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
    `CREATE INDEX IF NOT EXISTS destination_locations_country_city_idx
     ON destination_locations (country_id, city_name)`,
  );
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.sequelize.query(
    'DROP TABLE IF EXISTS destination_locations',
  );
}
