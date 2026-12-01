import { QueryInterface, QueryTypes } from 'sequelize';

export const phase = '105';
export const name = 'add export commercial code to sales contracts';

const FIVE_DIGIT_CODE_REGEX = /^\d{5}$/;

export async function up(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.sequelize.transaction(async (transaction) => {
    const seq = queryInterface.sequelize;

    await seq.query(
      `ALTER TABLE sales_contracts
       ADD COLUMN IF NOT EXISTS export_commercial_code VARCHAR(20) NULL;`,
      { transaction },
    );

    const rows = (await seq.query(
      `SELECT id, company_id, contract_number, export_commercial_code
       FROM sales_contracts
       ORDER BY COALESCE(company_id, 0) ASC, id ASC`,
      { type: QueryTypes.SELECT, transaction },
    )) as Array<{
      id: number;
      company_id: number | null;
      contract_number: string | null;
      export_commercial_code: string | null;
    }>;

    // Group contracts by company_id (0 bucket for null company_id)
    const byCompany = new Map<number, typeof rows>();
    for (const row of rows) {
      const companyKey = row.company_id != null ? Number(row.company_id) : 0;
      const group = byCompany.get(companyKey) || [];
      group.push(row);
      byCompany.set(companyKey, group);
    }

    for (const [, companyRows] of byCompany.entries()) {
      const assignedById = new Map<number, string>();
      const usedCodes = new Set<string>();
      let maxPreservedNumeric = 0;

      // Pass 1: preserve already-populated export_commercial_code or 5-digit numeric contract_number
      for (const row of companyRows) {
        const existingCode = String(row.export_commercial_code || '').trim();
        if (existingCode) {
          usedCodes.add(existingCode);
          if (/^\d+$/.test(existingCode)) {
            maxPreservedNumeric = Math.max(
              maxPreservedNumeric,
              parseInt(existingCode, 10),
            );
          }
          continue;
        }

        const trimmedContractNo = String(row.contract_number || '').trim();
        if (
          FIVE_DIGIT_CODE_REGEX.test(trimmedContractNo) &&
          !usedCodes.has(trimmedContractNo)
        ) {
          assignedById.set(row.id, trimmedContractNo);
          usedCodes.add(trimmedContractNo);
          maxPreservedNumeric = Math.max(
            maxPreservedNumeric,
            parseInt(trimmedContractNo, 10),
          );
        }
      }

      // Pass 2: assign sequential 5-digit codes starting at max(125, maxPreservedNumeric + 1)
      let nextSeq = Math.max(
        125,
        maxPreservedNumeric > 0 ? maxPreservedNumeric + 1 : 125,
      );

      for (const row of companyRows) {
        const existingCode = String(row.export_commercial_code || '').trim();
        if (existingCode || assignedById.has(row.id)) {
          continue;
        }

        while (usedCodes.has(String(nextSeq).padStart(5, '0'))) {
          nextSeq += 1;
        }
        const candidate = String(nextSeq).padStart(5, '0');
        assignedById.set(row.id, candidate);
        usedCodes.add(candidate);
        nextSeq += 1;
      }

      for (const [contractId, code] of assignedById.entries()) {
        await seq.query(
          `UPDATE sales_contracts
           SET export_commercial_code = :code
           WHERE id = :id AND export_commercial_code IS NULL`,
          {
            replacements: { id: contractId, code },
            transaction,
          },
        );
      }
    }

    await seq.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_sales_contracts_company_export_commercial_code
       ON sales_contracts (COALESCE(company_id, 0), export_commercial_code)
       WHERE export_commercial_code IS NOT NULL;`,
      { transaction },
    );
  });
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.sequelize.transaction(async (transaction) => {
    const seq = queryInterface.sequelize;
    await seq.query(
      `DROP INDEX IF EXISTS uq_sales_contracts_company_export_commercial_code;`,
      { transaction },
    );
    await seq.query(
      `ALTER TABLE sales_contracts
       DROP COLUMN IF EXISTS export_commercial_code;`,
      { transaction },
    );
  });
}
