import { QueryInterface } from 'sequelize';

export const phase = '106';
export const name = 'add international bank details to sales contracts';

export async function up(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.sequelize.transaction(async (transaction) => {
    await queryInterface.sequelize.query(
      `ALTER TABLE sales_contracts
       ADD COLUMN IF NOT EXISTS bank_details JSONB NULL;`,
      { transaction },
    );
  });
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.sequelize.transaction(async (transaction) => {
    await queryInterface.sequelize.query(
      `ALTER TABLE sales_contracts
       DROP COLUMN IF EXISTS bank_details;`,
      { transaction },
    );
  });
}
