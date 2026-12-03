import { QueryInterface } from 'sequelize';

export const phase = '36';
export const name = 'Link seller partners to companies and sales contracts to domestic banks';

export async function up(queryInterface: QueryInterface): Promise<void> {
  const transaction = await queryInterface.sequelize.transaction();
  try {
    const seq = queryInterface.sequelize;

    // 1. Add linked_company_id on partners (maps seller partner -> represented companies.id)
    await seq.query(
      `ALTER TABLE partners
       ADD COLUMN IF NOT EXISTS linked_company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL;`,
      { transaction },
    );

    await seq.query(
      `CREATE INDEX IF NOT EXISTS idx_partners_linked_company_id ON partners(linked_company_id);`,
      { transaction },
    );

    // 2. Add domestic_bank_id on sales_contracts (FK -> domestic_banks.id)
    await seq.query(
      `ALTER TABLE sales_contracts
       ADD COLUMN IF NOT EXISTS domestic_bank_id INTEGER REFERENCES domestic_banks(id) ON DELETE SET NULL;`,
      { transaction },
    );

    await seq.query(
      `CREATE INDEX IF NOT EXISTS idx_sales_contracts_domestic_bank_id ON sales_contracts(domestic_bank_id);`,
      { transaction },
    );

    // 3. One-time backfill of linked_company_id for existing seller partners.
    // Match exact normalized name / legalName or known entity alias against companies table
    // so runtime logic never relies on name matching.
    await seq.query(
      `UPDATE partners p
       SET linked_company_id = c.id
       FROM companies c
       WHERE p.linked_company_id IS NULL
         AND (
           LOWER(REGEXP_REPLACE(TRIM(p.entity_name), '\\s+', ' ', 'g')) =
             LOWER(REGEXP_REPLACE(TRIM(c.name), '\\s+', ' ', 'g'))
           OR LOWER(REGEXP_REPLACE(TRIM(p.entity_name), '\\s+', ' ', 'g')) =
             LOWER(REGEXP_REPLACE(TRIM(COALESCE(c."legalName", '')), '\\s+', ' ', 'g'))
           OR (
             LOWER(REGEXP_REPLACE(REPLACE(TRIM(p.entity_name), '.', ''), '\\s+', ' ', 'g')) = 'agricom impex pvt ltd'
             AND LOWER(REGEXP_REPLACE(REPLACE(TRIM(COALESCE(c."legalName", '')), '.', ''), '\\s+', ' ', 'g')) = 'agricom impex private limited'
           )
         );`,
      { transaction },
    );

    // 4. Backfill sales_contracts.domestic_bank_id from existing JSONB bank_details.selectedDomesticBankId
    await seq.query(
      `UPDATE sales_contracts sc
       SET domestic_bank_id = db.id
       FROM domestic_banks db
       WHERE sc.domestic_bank_id IS NULL
         AND sc.bank_details IS NOT NULL
         AND (sc.bank_details->>'selectedDomesticBankId') ~ '^[0-9]+$'
         AND db.id = (sc.bank_details->>'selectedDomesticBankId')::integer;`,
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
      `DROP INDEX IF EXISTS idx_sales_contracts_domestic_bank_id;
       ALTER TABLE sales_contracts DROP COLUMN IF EXISTS domestic_bank_id;`,
      { transaction },
    );

    await seq.query(
      `DROP INDEX IF EXISTS idx_partners_linked_company_id;
       ALTER TABLE partners DROP COLUMN IF EXISTS linked_company_id;`,
      { transaction },
    );

    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}
