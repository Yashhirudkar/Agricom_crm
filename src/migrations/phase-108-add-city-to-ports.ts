import { QueryInterface } from 'sequelize';

export const phase = '108';
export const name = 'add optional city to port master';

export async function up(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.sequelize.query(
    `ALTER TABLE ports ADD COLUMN IF NOT EXISTS city_name VARCHAR(150) NULL;`,
  );
  await queryInterface.sequelize.query(
    `CREATE INDEX IF NOT EXISTS idx_ports_country_city ON ports (country_id, city_name);`,
  );
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.sequelize.query(
    `DROP INDEX IF EXISTS idx_ports_country_city;`,
  );
  await queryInterface.sequelize.query(
    `ALTER TABLE ports DROP COLUMN IF EXISTS city_name;`,
  );
}
