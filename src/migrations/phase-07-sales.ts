import { QueryInterface, DataTypes, QueryTypes } from 'sequelize';

export const phase = '07';
export const name = 'Sales contracts (consolidated)';

const _migration_0 = (() => {
  const phase = '06';
  const name = 'Sales Contract Architecture (Header, Items, Documents & Files)';

  async function up(queryInterface: QueryInterface): Promise<void> {
    // ─── 1. sales_contracts ──────────────────────────────────────────────────────
    await queryInterface.createTable(
      'sales_contracts',
      {
        id: {
          type: DataTypes.INTEGER,
          primaryKey: true,
          autoIncrement: true,
          allowNull: false,
        },
        contract_number: {
          type: DataTypes.STRING(50),
          allowNull: false,
          unique: true,
        },
        financial_year: { type: DataTypes.STRING(20), allowNull: false },
        contract_date: { type: DataTypes.DATEONLY, allowNull: false },
        buyer_id: {
          type: DataTypes.INTEGER,
          allowNull: false,
          references: { model: 'partners', key: 'id' },
          onDelete: 'RESTRICT',
        },
        seller_id: {
          type: DataTypes.INTEGER,
          allowNull: true,
          references: { model: 'partners', key: 'id' },
          onDelete: 'SET NULL',
        },
        broker_id: {
          type: DataTypes.INTEGER,
          allowNull: true,
          references: { model: 'partners', key: 'id' },
          onDelete: 'SET NULL',
        },
        currency_code: { type: DataTypes.STRING(10), allowNull: false },
        total_quantity: {
          type: DataTypes.DECIMAL(12, 2),
          allowNull: false,
          defaultValue: 0,
        },
        total_amount: {
          type: DataTypes.DECIMAL(15, 2),
          allowNull: false,
          defaultValue: 0,
        },
        shipment_type_id: {
          type: DataTypes.INTEGER,
          allowNull: false,
          references: { model: 'shipment_types', key: 'id' },
          onDelete: 'RESTRICT',
        },
        payment_term_id: {
          type: DataTypes.INTEGER,
          allowNull: false,
          references: { model: 'payment_terms', key: 'id' },
          onDelete: 'RESTRICT',
        },
        origin_country_id: {
          type: DataTypes.INTEGER,
          allowNull: false,
          references: { model: 'countries', key: 'id' },
          onDelete: 'RESTRICT',
        },
        destination_country_id: {
          type: DataTypes.INTEGER,
          allowNull: false,
          references: { model: 'countries', key: 'id' },
          onDelete: 'RESTRICT',
        },
        port_of_loading: { type: DataTypes.STRING(255), allowNull: true },
        port_of_discharge: { type: DataTypes.STRING(255), allowNull: true },
        origin_country: { type: DataTypes.STRING(255), allowNull: true },
        origin_location_name: { type: DataTypes.STRING(255), allowNull: true },
        destination_location_name: {
          type: DataTypes.STRING(255),
          allowNull: true,
        },
        remarks: { type: DataTypes.TEXT, allowNull: true },
        origin_transport_mode: {
          type: DataTypes.STRING(30),
          allowNull: true,
          defaultValue: 'sea',
        },
        destination_transport_mode: {
          type: DataTypes.STRING(30),
          allowNull: true,
          defaultValue: 'sea',
        },
        terms: { type: DataTypes.JSONB, allowNull: true, defaultValue: [] },
        other_conditions: {
          type: DataTypes.JSONB,
          allowNull: true,
          defaultValue: [],
        },
        dispute_resolution: { type: DataTypes.JSONB, allowNull: true },
        force_majeure: { type: DataTypes.JSONB, allowNull: true },
        seller_company_name: { type: DataTypes.STRING(255), allowNull: true },
        seller_authorized_signatory: {
          type: DataTypes.STRING(255),
          allowNull: true,
        },
        seller_signature: { type: DataTypes.TEXT, allowNull: true },
        seller_company_seal: { type: DataTypes.TEXT, allowNull: true },
        buyer_company_name: { type: DataTypes.STRING(255), allowNull: true },
        buyer_authorized_signatory: {
          type: DataTypes.STRING(255),
          allowNull: true,
        },
        buyer_signature: { type: DataTypes.TEXT, allowNull: true },
        buyer_company_seal: { type: DataTypes.TEXT, allowNull: true },
        print_overrides: { type: DataTypes.JSONB, allowNull: true },
        contract_type: {
          type: DataTypes.STRING(50),
          allowNull: true,
          defaultValue: 'Export',
        },
        destination_selection_mode: {
          type: DataTypes.STRING(20),
          allowNull: true,
          defaultValue: 'select',
        },
        enquiry_destination: { type: DataTypes.STRING(500), allowNull: true },
        enquiry_id: {
          type: DataTypes.UUID,
          allowNull: true,
          references: { model: 'enquiries', key: 'id' },
          onDelete: 'SET NULL',
        },
        transport_mode: {
          type: DataTypes.STRING(50),
          allowNull: true,
          defaultValue: 'sea',
        },
        container_type: {
          type: DataTypes.STRING(50),
          allowNull: true,
          defaultValue: '40 FT',
        },
        tolerance_percentage: {
          type: DataTypes.DECIMAL(5, 2),
          allowNull: true,
          defaultValue: 5.0,
        },
        bank_details: { type: DataTypes.JSONB, allowNull: true },
        broker_signature_required: {
          type: DataTypes.BOOLEAN,
          allowNull: false,
          defaultValue: false,
        },
        export_commercial_code: { type: DataTypes.STRING(20), allowNull: true },
        status: {
          type: DataTypes.STRING(20),
          allowNull: false,
          defaultValue: 'Draft',
        },
        created_by: { type: DataTypes.INTEGER, allowNull: true },
        updated_by: { type: DataTypes.INTEGER, allowNull: true },
        created_at: {
          type: DataTypes.DATE,
          allowNull: false,
          field: 'created_at',
        },
        updated_at: {
          type: DataTypes.DATE,
          allowNull: false,
          field: 'updated_at',
        },
      },
      { ifNotExists: true } as any,
    );

    await queryInterface
      .addIndex('sales_contracts', ['status'], {
        name: 'sales_contracts_status',
      })
      .catch(() => {});
    await queryInterface
      .addIndex('sales_contracts', ['buyer_id'], {
        name: 'sales_contracts_buyer_id',
      })
      .catch(() => {});
    await queryInterface
      .addIndex('sales_contracts', ['financial_year'], {
        name: 'sales_contracts_financial_year',
      })
      .catch(() => {});

    // ─── 2. sales_contract_items ─────────────────────────────────────────────────
    await queryInterface.createTable(
      'sales_contract_items',
      {
        id: {
          type: DataTypes.INTEGER,
          primaryKey: true,
          autoIncrement: true,
          allowNull: false,
        },
        sales_contract_id: {
          type: DataTypes.INTEGER,
          allowNull: false,
          references: { model: 'sales_contracts', key: 'id' },
          onDelete: 'CASCADE',
        },
        product_id: {
          type: DataTypes.INTEGER,
          allowNull: false,
          references: { model: 'products', key: 'id' },
          onDelete: 'RESTRICT',
        },
        quantity: {
          type: DataTypes.DECIMAL(12, 2),
          allowNull: false,
          defaultValue: 0,
        },
        unit_price: {
          type: DataTypes.DECIMAL(12, 2),
          allowNull: false,
          defaultValue: 0,
        },
        amount: {
          type: DataTypes.DECIMAL(15, 2),
          allowNull: false,
          defaultValue: 0,
        },
        bag_type_id: {
          type: DataTypes.INTEGER,
          allowNull: false,
          references: { model: 'bag_types', key: 'id' },
          onDelete: 'RESTRICT',
        },
        packing_type_id: {
          type: DataTypes.INTEGER,
          allowNull: false,
          references: { model: 'packing_types', key: 'id' },
          onDelete: 'RESTRICT',
        },
        bag_specification_id: {
          type: DataTypes.INTEGER,
          allowNull: true,
          references: { model: 'bag_specifications', key: 'id' },
          onDelete: 'SET NULL',
        },
        qty_per_count: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
        origin: { type: DataTypes.STRING(150), allowNull: true },
        quality: { type: DataTypes.STRING(255), allowNull: true },
        marking: { type: DataTypes.STRING(500), allowNull: true },
        container_type: { type: DataTypes.STRING(50), allowNull: true },
        unit_count: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
        tolerance_percentage: {
          type: DataTypes.DECIMAL(5, 2),
          allowNull: true,
        },
        quantity_description: { type: DataTypes.TEXT, allowNull: true },
        remarks: { type: DataTypes.STRING(500), allowNull: true },
        created_at: {
          type: DataTypes.DATE,
          allowNull: false,
          field: 'created_at',
        },
        updated_at: {
          type: DataTypes.DATE,
          allowNull: false,
          field: 'updated_at',
        },
      },
      { ifNotExists: true } as any,
    );

    // ─── 3. sales_contract_documents ─────────────────────────────────────────────
    await queryInterface.createTable(
      'sales_contract_documents',
      {
        id: {
          type: DataTypes.INTEGER,
          primaryKey: true,
          autoIncrement: true,
          allowNull: false,
        },
        sales_contract_id: {
          type: DataTypes.INTEGER,
          allowNull: false,
          references: { model: 'sales_contracts', key: 'id' },
          onDelete: 'CASCADE',
        },
        document_type: { type: DataTypes.STRING(100), allowNull: false },
        document_name: { type: DataTypes.STRING(255), allowNull: false },
        is_required: {
          type: DataTypes.BOOLEAN,
          allowNull: false,
          defaultValue: false,
        },
        status: {
          type: DataTypes.STRING(50),
          allowNull: false,
          defaultValue: 'PENDING',
        },
        notes: { type: DataTypes.TEXT, allowNull: true },
        created_at: {
          type: DataTypes.DATE,
          allowNull: false,
          field: 'created_at',
        },
        updated_at: {
          type: DataTypes.DATE,
          allowNull: false,
          field: 'updated_at',
        },
      },
      { ifNotExists: true } as any,
    );

    // ─── 4. sales_contract_document_files ────────────────────────────────────────
    await queryInterface.createTable(
      'sales_contract_document_files',
      {
        id: {
          type: DataTypes.INTEGER,
          primaryKey: true,
          autoIncrement: true,
          allowNull: false,
        },
        sales_contract_id: {
          type: DataTypes.INTEGER,
          allowNull: false,
          references: { model: 'sales_contracts', key: 'id' },
          onDelete: 'CASCADE',
        },
        document_id: {
          type: DataTypes.INTEGER,
          allowNull: true,
          references: { model: 'sales_contract_documents', key: 'id' },
          onDelete: 'SET NULL',
        },
        file_name: { type: DataTypes.STRING(255), allowNull: false },
        file_path: { type: DataTypes.STRING(1000), allowNull: false },
        mime_type: { type: DataTypes.STRING(100), allowNull: true },
        file_size: { type: DataTypes.INTEGER, allowNull: true },
        uploaded_by: {
          type: DataTypes.INTEGER,
          allowNull: true,
          references: { model: 'users', key: 'id' },
          onDelete: 'SET NULL',
        },
        created_at: {
          type: DataTypes.DATE,
          allowNull: false,
          field: 'created_at',
        },
        updated_at: {
          type: DataTypes.DATE,
          allowNull: false,
          field: 'updated_at',
        },
      },
      { ifNotExists: true } as any,
    );

    console.log('✅ Phase 07 - Sales Contract tables created successfully');
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    await queryInterface
      .dropTable('sales_contract_document_files')
      .catch(() => {});
    await queryInterface.dropTable('sales_contract_documents').catch(() => {});
    await queryInterface.dropTable('sales_contract_items').catch(() => {});
    await queryInterface.dropTable('sales_contracts').catch(() => {});
    console.log('✅ Phase 07 - Sales Contract tables dropped');
  }
  return { up, down };
})();

const _phase_75 = (() => {
  const phase = '75';
  const name = 'backfill-sales-contract-items-quality';

  async function up(queryInterface: QueryInterface): Promise<void> {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.sequelize.query(
        `UPDATE sales_contract_items
         SET quality = TRIM(COALESCE(
           NULLIF(sc.print_overrides->>('quality_' || ir.item_idx), ''),
           NULLIF(sc.print_overrides->>'quality_0', '')
         ))
         FROM (
           SELECT id, sales_contract_id,
                  (ROW_NUMBER() OVER (PARTITION BY sales_contract_id ORDER BY id ASC) - 1) as item_idx
           FROM sales_contract_items
         ) ir
         JOIN sales_contracts sc ON sc.id = ir.sales_contract_id
         WHERE sales_contract_items.id = ir.id
           AND (sales_contract_items.quality IS NULL OR TRIM(sales_contract_items.quality) = '')
           AND sc.print_overrides IS NOT NULL
           AND (
             (sc.print_overrides ? ('quality_' || ir.item_idx) AND TRIM(sc.print_overrides->>('quality_' || ir.item_idx)) <> '')
             OR (sc.print_overrides ? 'quality_0' AND TRIM(sc.print_overrides->>'quality_0') <> '')
           );`,
        { transaction },
      );

      await queryInterface.sequelize.query(
        `UPDATE sales_contract_items
         SET quality = TRIM(e.purity)
         FROM sales_contracts sc
         JOIN enquiries e ON sc.enquiry_id = e.id
         WHERE sales_contract_items.sales_contract_id = sc.id
           AND (sales_contract_items.quality IS NULL OR TRIM(sales_contract_items.quality) = '')
           AND e.purity IS NOT NULL
           AND TRIM(e.purity) <> '';`,
        { transaction },
      );

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  return { up };
})();

const _migration_1 = (() => {
  const phase = '34';
  const name = 'Sales contracts (consolidated)';

  const _phase_34 = (() => {
    const phase = '34';
    const name = 'Ensure unique index on sales_contracts contract_number';

    async function up(queryInterface: QueryInterface): Promise<void> {
      const transaction = await queryInterface.sequelize.transaction();
      try {
        // The model already declares @Unique on contractNumber.
        // This migration ensures the unique constraint/index exists in DB
        // even for environments that bootstrapped before this change.
        // Using IF NOT EXISTS to be idempotent.

        // Check if the unique constraint already exists
        const [results]: any = await queryInterface.sequelize.query(
          `SELECT constraint_name
           FROM information_schema.table_constraints
           WHERE table_name = 'sales_contracts'
             AND constraint_type = 'UNIQUE'
             AND constraint_name LIKE '%contract_number%'
           LIMIT 1`,
          { transaction },
        );

        if (!results || results.length === 0) {
          // Add unique constraint if missing
          await queryInterface.sequelize.query(
            `ALTER TABLE sales_contracts
             ADD CONSTRAINT sales_contracts_contract_number_key UNIQUE (contract_number)`,
            { transaction },
          );
        }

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
          `ALTER TABLE sales_contracts
           DROP CONSTRAINT IF EXISTS sales_contracts_contract_number_key`,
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

  const _phase_73 = (() => {
    const phase = '73';
    const name = 'Create monthly_targets table';

    async function up(queryInterface: QueryInterface): Promise<void> {
      const sequelize = queryInterface.sequelize;

      await sequelize.query(`
        CREATE TABLE IF NOT EXISTS monthly_targets (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          month INTEGER NOT NULL,
          year INTEGER NOT NULL,
          target_mt NUMERIC(12, 2) NOT NULL,
          is_locked BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT uq_monthly_targets_user_month_year UNIQUE (user_id, month, year)
        );
      `);

      await sequelize.query(`
        CREATE INDEX IF NOT EXISTS idx_monthly_targets_user_year_month 
        ON monthly_targets (user_id, year, month);
      `);
    }

    async function down(queryInterface: QueryInterface): Promise<void> {
      const sequelize = queryInterface.sequelize;
      await sequelize.query(`
        DROP TABLE IF EXISTS monthly_targets;
      `);
    }
    return { up, down };
  })();

  async function up(queryInterface: QueryInterface): Promise<void> {
    await _phase_34.up(queryInterface);
    await _phase_73.up(queryInterface);
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    let hasError = false;
    let firstError: any;
    try {
      await (
        _phase_73.down as (queryInterface: QueryInterface) => Promise<void>
      )(queryInterface);
    } catch (error) {
      if (!hasError) {
        hasError = true;
        firstError = error;
      }
    }
    try {
      await (
        _phase_34.down as (queryInterface: QueryInterface) => Promise<void>
      )(queryInterface);
    } catch (error) {
      if (!hasError) {
        hasError = true;
        firstError = error;
      }
    }
    if (hasError) throw firstError;
  }
  return { up, down };
})();

export async function up(queryInterface: QueryInterface): Promise<void> {
  await _migration_0.up(queryInterface);
  await _migration_1.up(queryInterface);
  await _phase_75.up(queryInterface);
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  let hasError = false;
  let firstError: any;
  try {
    await (
      _migration_1.down as (queryInterface: QueryInterface) => Promise<void>
    )(queryInterface);
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (
      _migration_0.down as (queryInterface: QueryInterface) => Promise<void>
    )(queryInterface);
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  if (hasError) throw firstError;
}
