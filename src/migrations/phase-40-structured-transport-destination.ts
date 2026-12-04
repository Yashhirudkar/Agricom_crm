import { QueryInterface } from 'sequelize';

export const phase = '117';
export const name = 'Add structured destination fields to transport details';

export async function up(queryInterface: QueryInterface): Promise<void> {
  const transaction = await queryInterface.sequelize.transaction();
  try {
    const seq = queryInterface.sequelize;
    await seq.query(
      `ALTER TABLE transport_details
       ADD COLUMN IF NOT EXISTS destination_country VARCHAR(100) NULL,
       ADD COLUMN IF NOT EXISTS destination_city VARCHAR(100) NULL,
       ADD COLUMN IF NOT EXISTS destination_place VARCHAR(100) NULL,
       ADD COLUMN IF NOT EXISTS destination_zip_code VARCHAR(20) NULL;`,
      { transaction },
    );
    await seq.query(
      `ALTER TABLE enquiries
       ADD COLUMN IF NOT EXISTS destination_place VARCHAR(100) NULL;`,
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
      `ALTER TABLE transport_details
       DROP COLUMN IF EXISTS destination_zip_code,
       DROP COLUMN IF EXISTS destination_place,
       DROP COLUMN IF EXISTS destination_city,
       DROP COLUMN IF EXISTS destination_country;`,
      { transaction },
    );
    await seq.query(
      `ALTER TABLE enquiries DROP COLUMN IF EXISTS destination_place;`,
      { transaction },
    );
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}
