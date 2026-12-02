import { QueryInterface } from 'sequelize';

export const phase = '115';
export const name = 'Add freight_confirmation_viewed flag to enquiries';

export async function up(queryInterface: QueryInterface): Promise<void> {
  const seq = queryInterface.sequelize;
  const transaction = await seq.transaction();

  try {
    await seq.query(
      `ALTER TABLE "enquiries"
        ADD COLUMN IF NOT EXISTS "freight_confirmation_viewed" BOOLEAN NOT NULL DEFAULT FALSE;`,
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
        DROP COLUMN IF EXISTS "freight_confirmation_viewed";`,
      { transaction },
    );

    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}
