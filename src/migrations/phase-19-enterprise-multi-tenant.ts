import { QueryInterface, DataTypes, QueryTypes } from 'sequelize';

export const phase = '19';
export const name = 'enterprise-multi-tenant';

const _phase_105 = (() => {
  const phase = '105';
  const name = 'add export commercial code to sales contracts';

  const FIVE_DIGIT_CODE_REGEX = /^\d{5}$/;

  async function up(queryInterface: QueryInterface): Promise<void> {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const seq = queryInterface.sequelize;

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

  async function down(queryInterface: QueryInterface): Promise<void> {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const seq = queryInterface.sequelize;
      await seq.query(
        `DROP INDEX IF EXISTS uq_sales_contracts_company_export_commercial_code;`,
        { transaction },
      );
    });
  }
  return { up, down };
})();

export async function up(queryInterface: QueryInterface): Promise<void> {
  const transaction = await queryInterface.sequelize.transaction();
  try {
    const tablesToMigrate = [
      'trade_documents',
      'shipment_types',
      'products',
      'payment_terms',
      'partner_roles',
      'partners',
      'partner_products',
      'partner_followups',
      'partner_dynamic_values',
      'partner_dnb_reports',
      'partner_contacts',
      'categories',
      'bag_types',
      'packing_types',
      'bag_specifications',
      'product_bag_assignments',
      'equipment_options',
      'partner_role_dynamic_configs',
      'partner_dynamic_config_history',
      'enquiries',
      'quotations',
      'quotation_items',
      'quotation_sequences',
      'sales_contracts',
      'sales_contract_items',
      'sales_contract_shipments',
      'sales_contract_documents',
      'sales_contract_document_files',
      'purchase_contracts',
      'purchase_contract_items',
      'purchase_contract_shipments',
      'purchase_contract_activities',
      'purchase_contract_attachments',
      'purchase_contract_required_documents',
      'cargo_availability',
      'cargo_documents',
      'cargo_loading',
      'cargo_readiness',
      'cargo_shipment_allocations',
      'logistics',
      'freight_quotes',
      'freight_charge_master',
      'freight_quote_charges',
      'monthly_stock_summary_countries',
      'monthly_stock_sections',
      'monthly_stock_section_rows',
      'monthly_stock_section_columns',
      'monthly_stock_row_cells',
      'tasks',
      'task_activities',
      'task_assignees',
      'task_attachments',
      'task_checklists',
      'task_comment_histories',
      'task_comment_mentions',
      'task_comments',
      'task_custom_field_values',
      'task_custom_fields',
      'task_dependencies',
      'task_label_maps',
      'task_labels',
      'task_priorities',
      'task_recurrence_exceptions',
      'task_recurrences',
      'task_sequences',
      'task_sla_rules',
      'task_status_transitions',
      'task_statuses',
      'task_template_items',
      'task_templates',
      'task_time_logs',
      'attachments',
      'attachment_tags',
      'attachment_audit_logs',
      'notifications',
      'notification_logs',
    ];

    for (const table of tablesToMigrate) {
      let tableInfo: any;
      try {
        tableInfo = await queryInterface.describeTable(table);
      } catch (e) {
        console.log(`Table ${table} does not exist, skipping...`);
        continue;
      }

      if (!tableInfo.company_id) {
        await queryInterface.addColumn(
          table,
          'company_id',
          {
            type: DataTypes.INTEGER,
            allowNull: true,
            references: {
              model: 'companies',
              key: 'id',
            },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
          },
          { transaction },
        );

        // Check if index exists before adding
        const [indexResults] = await queryInterface.sequelize.query(
          `
          SELECT indexname
          FROM pg_indexes
          WHERE tablename = '${table}' AND indexname = '${table}_company_id_idx' OR indexname = '${table}_company_id';
        `,
          { transaction },
        );

        if ((indexResults as any[]).length === 0) {
          await queryInterface.addIndex(table, ['company_id'], { transaction });
        }
      } else {
        console.log(
          `Column company_id already exists in ${table}, skipping addColumn...`,
        );
      }
    }

    // Special fix for quotation_sequences unique index
    const [removeIdxResults] = await queryInterface.sequelize.query(
      `
      SELECT indexname
      FROM pg_indexes
      WHERE tablename = 'quotation_sequences' AND indexname = 'quotation_sequences_period';
    `,
      { transaction },
    );

    if ((removeIdxResults as any[]).length > 0) {
      await queryInterface.removeIndex(
        'quotation_sequences',
        'quotation_sequences_period',
        { transaction },
      );
    }

    const [addIdxResults] = await queryInterface.sequelize.query(
      `
      SELECT indexname
      FROM pg_indexes
      WHERE tablename = 'quotation_sequences' AND indexname = 'quotation_sequences_period_company_id';
    `,
      { transaction },
    );

    if ((addIdxResults as any[]).length === 0) {
      await queryInterface.addIndex(
        'quotation_sequences',
        ['period', 'company_id'],
        {
          unique: true,
          name: 'quotation_sequences_period_company_id',
          transaction,
        },
      );
    }

    // Special fields for audit_logs
    let auditLogsInfo: any;
    try {
      auditLogsInfo = await queryInterface.describeTable('audit_logs');
    } catch (e) {}

    if (auditLogsInfo) {
      if (!auditLogsInfo.targetCompanyId) {
        await queryInterface.addColumn(
          'audit_logs',
          'targetCompanyId',
          {
            type: DataTypes.INTEGER,
            allowNull: true,
            references: { model: 'companies', key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'SET NULL',
          },
          { transaction },
        );
      }
      if (!auditLogsInfo.requestPath) {
        await queryInterface.addColumn(
          'audit_logs',
          'requestPath',
          {
            type: DataTypes.STRING(255),
            allowNull: true,
          },
          { transaction },
        );
      }
    }

    await transaction.commit();
    console.log('Phase 19 - Enterprise Multi-Tenant Migration Completed.');
  } catch (error) {
    await transaction.rollback();
    console.error('Migration failed:', error);
    throw error;
  }
  await _phase_105.up(queryInterface);
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  await _phase_105.down(queryInterface);
  const transaction = await queryInterface.sequelize.transaction();
  try {
    // Revert special index
    const [removeIdxResults] = await queryInterface.sequelize.query(
      `
      SELECT indexname
      FROM pg_indexes
      WHERE tablename = 'quotation_sequences' AND indexname = 'quotation_sequences_period_company_id';
    `,
      { transaction },
    );

    if ((removeIdxResults as any[]).length > 0) {
      await queryInterface.removeIndex(
        'quotation_sequences',
        'quotation_sequences_period_company_id',
        { transaction },
      );
    }

    const [addIdxResults] = await queryInterface.sequelize.query(
      `
      SELECT indexname
      FROM pg_indexes
      WHERE tablename = 'quotation_sequences' AND indexname = 'quotation_sequences_period';
    `,
      { transaction },
    );

    if ((addIdxResults as any[]).length === 0) {
      await queryInterface.addIndex('quotation_sequences', ['period'], {
        unique: true,
        name: 'quotation_sequences_period',
        transaction,
      });
    }

    const tablesToMigrate = [
      'trade_documents',
      'shipment_types',
      'products',
      'payment_terms',
      'partner_roles',
      'partners',
      'partner_products',
      'partner_followups',
      'partner_dynamic_values',
      'partner_dnb_reports',
      'partner_contacts',
      'categories',
      'bag_types',
      'packing_types',
      'bag_specifications',
      'product_bag_assignments',
      'equipment_options',
      'partner_role_dynamic_configs',
      'partner_dynamic_config_history',
      'enquiries',
      'quotations',
      'quotation_items',
      'quotation_sequences',
      'sales_contracts',
      'sales_contract_items',
      'sales_contract_shipments',
      'sales_contract_documents',
      'sales_contract_document_files',
      'purchase_contracts',
      'purchase_contract_items',
      'purchase_contract_shipments',
      'purchase_contract_activities',
      'purchase_contract_attachments',
      'purchase_contract_required_documents',
      'cargo_availability',
      'cargo_documents',
      'cargo_loading',
      'cargo_readiness',
      'cargo_shipment_allocations',
      'logistics',
      'freight_quotes',
      'freight_charge_master',
      'freight_quote_charges',
      'monthly_stock_summary_countries',
      'monthly_stock_sections',
      'monthly_stock_section_rows',
      'monthly_stock_section_columns',
      'monthly_stock_row_cells',
      'tasks',
      'task_activities',
      'task_assignees',
      'task_attachments',
      'task_checklists',
      'task_comment_histories',
      'task_comment_mentions',
      'task_comments',
      'task_custom_field_values',
      'task_custom_fields',
      'task_dependencies',
      'task_label_maps',
      'task_labels',
      'task_priorities',
      'task_recurrence_exceptions',
      'task_recurrences',
      'task_sequences',
      'task_sla_rules',
      'task_status_transitions',
      'task_statuses',
      'task_template_items',
      'task_templates',
      'task_time_logs',
      'attachments',
      'attachment_tags',
      'attachment_audit_logs',
      'notifications',
      'notification_logs',
    ];

    for (const table of tablesToMigrate) {
      let tableInfo: any;
      try {
        tableInfo = await queryInterface.describeTable(table);
      } catch (e) {
        continue;
      }

      if (tableInfo.company_id) {
        await queryInterface.removeColumn(table, 'company_id', { transaction });
      }
    }

    let auditLogsInfo: any;
    try {
      auditLogsInfo = await queryInterface.describeTable('audit_logs');
    } catch (e) {}

    if (auditLogsInfo) {
      if (auditLogsInfo.targetCompanyId) {
        await queryInterface.removeColumn('audit_logs', 'targetCompanyId', {
          transaction,
        });
      }
      if (auditLogsInfo.requestPath) {
        await queryInterface.removeColumn('audit_logs', 'requestPath', {
          transaction,
        });
      }
    }

    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}
