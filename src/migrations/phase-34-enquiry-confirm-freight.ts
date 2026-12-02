import { QueryInterface } from 'sequelize';

export const phase = '114';
export const name = 'Add freight details and shipment unit counts to enquiries';

export async function up(queryInterface: QueryInterface): Promise<void> {
  const seq = queryInterface.sequelize;
  const transaction = await seq.transaction();

  try {
    await seq.query(
      `ALTER TABLE "enquiries"
        ADD COLUMN IF NOT EXISTS "freight_amount" DECIMAL(15, 4) NULL,
        ADD COLUMN IF NOT EXISTS "freight_currency" VARCHAR(10) NULL,
        ADD COLUMN IF NOT EXISTS "container_count" INTEGER NULL,
        ADD COLUMN IF NOT EXISTS "truck_count" INTEGER NULL,
        ADD COLUMN IF NOT EXISTS "wagon_count" INTEGER NULL,
        ADD COLUMN IF NOT EXISTS "vessel_count" INTEGER NULL;`,
      { transaction },
    );

    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  const seq = queryInterface.sequelize;
  const transaction = await seq.transaction();

  try {
    await seq.query(
      `ALTER TABLE "enquiries"
        DROP COLUMN IF EXISTS "vessel_count",
        DROP COLUMN IF EXISTS "wagon_count",
        DROP COLUMN IF EXISTS "truck_count",
        DROP COLUMN IF EXISTS "container_count",
        DROP COLUMN IF EXISTS "freight_currency",
        DROP COLUMN IF EXISTS "freight_amount";`,
      { transaction },
    );

    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}
