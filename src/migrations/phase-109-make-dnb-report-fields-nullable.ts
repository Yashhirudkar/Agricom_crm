import { QueryInterface } from 'sequelize';

export const phase = '109';
export const name = 'make-dnb-report-fields-nullable';

export async function up(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.sequelize.query(
    `ALTER TABLE partner_dnb_reports
     ALTER COLUMN risk_factor DROP NOT NULL,
     ALTER COLUMN credit_limit DROP NOT NULL,
     ALTER COLUMN failure_score DROP NOT NULL,
     ALTER COLUMN paydex DROP NOT NULL,
     ALTER COLUMN dnb_rating DROP NOT NULL;`,
  );
}

export async function down(queryInterface: QueryInterface): Promise<void> {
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
