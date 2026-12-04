import { QueryInterface } from 'sequelize';

export const phase = '116';
export const name = 'Add selected_freight_id to shipments and is_auto_preferred to freight_quotes';

export async function up(queryInterface: QueryInterface): Promise<void> {
  const transaction = await queryInterface.sequelize.transaction();
  try {
    const seq = queryInterface.sequelize;

    await seq.query(
      `ALTER TABLE sales_contract_shipments
       ADD COLUMN IF NOT EXISTS selected_freight_id INTEGER NULL
       REFERENCES freight_quotes(id) ON DELETE SET NULL;`,
      { transaction },
    );

    await seq.query(
      `CREATE INDEX IF NOT EXISTS idx_sales_contract_shipments_selected_freight_id
       ON sales_contract_shipments(selected_freight_id);`,
      { transaction },
    );

    await seq.query(
      `ALTER TABLE freight_quotes
       ADD COLUMN IF NOT EXISTS is_auto_preferred BOOLEAN NOT NULL DEFAULT false;`,
      { transaction },
    );

    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  const transaction = await queryInterface.sequelize.transaction();
  try {
    const seq = queryInterface.sequelize;

    await seq.query(
      `DROP INDEX IF EXISTS idx_sales_contract_shipments_selected_freight_id;`,
      { transaction },
    );

    await seq.query(
      `ALTER TABLE sales_contract_shipments
       DROP COLUMN IF EXISTS selected_freight_id;`,
      { transaction },
    );

    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}
