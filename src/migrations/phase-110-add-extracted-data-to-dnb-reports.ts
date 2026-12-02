import { QueryInterface } from 'sequelize';

export const phase = '110';
export const name = 'add-extracted-data-to-dnb-reports';

export async function up(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.sequelize.query(
    `ALTER TABLE partner_dnb_reports
     ADD COLUMN IF NOT EXISTS extracted_data JSONB NULL;`,
  );
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.sequelize.query(
    `ALTER TABLE partner_dnb_reports
     DROP COLUMN IF EXISTS extracted_data;`,
  );
}
