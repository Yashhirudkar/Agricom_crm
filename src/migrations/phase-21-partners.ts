import { QueryInterface, DataTypes, QueryTypes } from 'sequelize';

export const phase = '21';
export const name = 'Partner management (consolidated)';

const _phase_36 = (() => {
  const phase = '36';
  const name = 'Add loading_address to partners';

  async function up(queryInterface: QueryInterface): Promise<void> {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.addColumn(
        'partners',
        'loading_address',
        {
          type: DataTypes.STRING(1000),
          allowNull: true,
        },
        { transaction },
      );

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.removeColumn('partners', 'loading_address', {
        transaction,
      });
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }
  return { up, down };
})();

const _phase_65 = (() => {
  const phase = '65';
  const name = 'add-annual-turnover';

  async function up(queryInterface: QueryInterface): Promise<void> {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.sequelize.query(
        `ALTER TABLE partners ADD COLUMN IF NOT EXISTS annual_turnover DECIMAL(18,2);`,
        { transaction },
      );
      await queryInterface.sequelize.query(
        `ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS partner_annual_turnover DECIMAL(18,2);`,
        { transaction },
      );
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.sequelize.query(
        `ALTER TABLE partners DROP COLUMN IF EXISTS annual_turnover;`,
        { transaction },
      );
      await queryInterface.sequelize.query(
        `ALTER TABLE enquiries DROP COLUMN IF EXISTS partner_annual_turnover;`,
        { transaction },
      );
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }
  return { up, down };
})();

const _phase_109 = (() => {
  const phase = '109';
  const name = 'make-dnb-report-fields-nullable';

  async function up(queryInterface: QueryInterface): Promise<void> {
    await queryInterface.sequelize.query(
      `ALTER TABLE partner_dnb_reports
       ALTER COLUMN risk_factor DROP NOT NULL,
       ALTER COLUMN credit_limit DROP NOT NULL,
       ALTER COLUMN failure_score DROP NOT NULL,
       ALTER COLUMN paydex DROP NOT NULL,
       ALTER COLUMN dnb_rating DROP NOT NULL;`,
    );
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    await queryInterface.sequelize.query(
      `UPDATE partner_dnb_reports
       SET risk_factor = COALESCE(risk_factor, 'MODERATE'),
           credit_limit = COALESCE(credit_limit, 0),
           failure_score = COALESCE(failure_score, '0'),
           paydex = COALESCE(paydex, 0),
           dnb_rating = COALESCE(dnb_rating, 'N/A');
       ALTER TABLE partner_dnb_reports
       ALTER COLUMN risk_factor SET NOT NULL,
       ALTER COLUMN credit_limit SET NOT NULL,
       ALTER COLUMN failure_score SET NOT NULL,
       ALTER COLUMN paydex SET NOT NULL,
       ALTER COLUMN dnb_rating SET NOT NULL;`,
    );
  }
  return { up, down };
})();

const _phase_110 = (() => {
  const phase = '110';
  const name = 'add-extracted-data-to-dnb-reports';

  async function up(queryInterface: QueryInterface): Promise<void> {
    await queryInterface.sequelize.query(
      `ALTER TABLE partner_dnb_reports
       ADD COLUMN IF NOT EXISTS extracted_data JSONB NULL;`,
    );
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    await queryInterface.sequelize.query(
      `ALTER TABLE partner_dnb_reports
       DROP COLUMN IF EXISTS extracted_data;`,
    );
  }
  return { up, down };
})();

export async function up(queryInterface: QueryInterface): Promise<void> {
  await _phase_36.up(queryInterface);
  await _phase_65.up(queryInterface);
  await _phase_109.up(queryInterface);
  await _phase_110.up(queryInterface);
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  let hasError = false;
  let firstError: any;
  try {
    await (
      _phase_110.down as (queryInterface: QueryInterface) => Promise<void>
    )(queryInterface);
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (
      _phase_109.down as (queryInterface: QueryInterface) => Promise<void>
    )(queryInterface);
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_65.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_36.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  if (hasError) throw firstError;
}
