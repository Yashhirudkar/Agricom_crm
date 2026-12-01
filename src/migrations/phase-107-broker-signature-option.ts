import { QueryInterface } from 'sequelize';

export const phase = '107';
export const name = 'add optional broker signature to sales contracts';

export async function up(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.sequelize.transaction(async (transaction) => {
    await queryInterface.sequelize.query(
      `ALTER TABLE sales_contracts
       ADD COLUMN IF NOT EXISTS broker_signature_required BOOLEAN NOT NULL DEFAULT FALSE;`,
      { transaction },
    );
  });
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.sequelize.transaction(async (transaction) => {
    await queryInterface.sequelize.query(
      `ALTER TABLE sales_contracts
       DROP COLUMN IF EXISTS broker_signature_required;`,
      { transaction },
    );
  });
}
