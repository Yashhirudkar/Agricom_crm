import { QueryInterface } from 'sequelize';

export const phase = '118';
export const name = 'Deduplicate equipment options and enforce unique values';

export async function up(queryInterface: QueryInterface): Promise<void> {
  const transaction = await queryInterface.sequelize.transaction();
  try {
    await queryInterface.sequelize.query(
      `WITH ranked_options AS (
         SELECT id,
                ROW_NUMBER() OVER (
                  PARTITION BY UPPER(BTRIM(category)),
                               COALESCE(company_id, 0),
                               UPPER(BTRIM(value))
                  ORDER BY is_active DESC, id ASC
                ) AS row_number
         FROM equipment_options
       )
       DELETE FROM equipment_options
       WHERE id IN (
         SELECT id FROM ranked_options WHERE row_number > 1
       );`,
      { transaction },
    );

    await queryInterface.sequelize.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_equipment_options_category_company_value_norm
       ON equipment_options (
         UPPER(BTRIM(category)),
         COALESCE(company_id, 0),
         UPPER(BTRIM(value))
       );`,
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
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS uq_equipment_options_category_company_value_norm;',
      { transaction },
    );
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}
