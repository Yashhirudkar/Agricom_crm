import { QueryInterface } from 'sequelize';

export const phase = '37';
export const name =
  'Increase sales and purchase contract quantity precision to three decimals';

export async function up(queryInterface: QueryInterface): Promise<void> {
  const transaction = await queryInterface.sequelize.transaction();
  try {
    const seq = queryInterface.sequelize;

    await seq.query(
      `ALTER TABLE sales_contracts
         ALTER COLUMN total_quantity TYPE DECIMAL(12, 3)
           USING total_quantity::DECIMAL(12, 3);`,
      { transaction },
    );

    await seq.query(
      `ALTER TABLE sales_contract_items
         ALTER COLUMN quantity TYPE DECIMAL(12, 3)
           USING quantity::DECIMAL(12, 3),
         ALTER COLUMN qty_per_count TYPE DECIMAL(12, 3)
           USING qty_per_count::DECIMAL(12, 3);`,
      { transaction },
    );

    await seq.query(
      `ALTER TABLE sales_contract_shipments
         ALTER COLUMN quantity TYPE DECIMAL(12, 3)
           USING quantity::DECIMAL(12, 3);`,
      { transaction },
    );

    await seq.query(
      `ALTER TABLE purchase_contract_items
         ALTER COLUMN quantity TYPE DECIMAL(12, 3)
           USING quantity::DECIMAL(12, 3);`,
      { transaction },
    );

    await seq.query(
      `ALTER TABLE purchase_contract_shipments
         ALTER COLUMN allocated_quantity TYPE DECIMAL(12, 3)
           USING allocated_quantity::DECIMAL(12, 3);`,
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
      `ALTER TABLE purchase_contract_shipments
         ALTER COLUMN allocated_quantity TYPE DECIMAL(12, 2)
           USING allocated_quantity::DECIMAL(12, 2);`,
      { transaction },
    );

    await seq.query(
      `ALTER TABLE purchase_contract_items
         ALTER COLUMN quantity TYPE DECIMAL(12, 2)
           USING quantity::DECIMAL(12, 2);`,
      { transaction },
    );

    await seq.query(
      `ALTER TABLE sales_contract_shipments
         ALTER COLUMN quantity TYPE DECIMAL(12, 2)
           USING quantity::DECIMAL(12, 2);`,
      { transaction },
    );

    await seq.query(
      `ALTER TABLE sales_contract_items
         ALTER COLUMN quantity TYPE DECIMAL(12, 2)
           USING quantity::DECIMAL(12, 2),
         ALTER COLUMN qty_per_count TYPE DECIMAL(12, 2)
           USING qty_per_count::DECIMAL(12, 2);`,
      { transaction },
    );

    await seq.query(
      `ALTER TABLE sales_contracts
         ALTER COLUMN total_quantity TYPE DECIMAL(12, 2)
           USING total_quantity::DECIMAL(12, 2);`,
      { transaction },
    );

    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}
