import { QueryInterface, DataTypes, QueryTypes } from 'sequelize';

export const phase = '24';
export const name = 'Shipment execution (consolidated)';

const _phase_42 = (() => {
  const phase = '42';
  const name = 'add-shipment-sequence';

  async function up(queryInterface: QueryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const tables = [
        'sales_contract_shipments',
        'purchase_contract_shipments',
        'purchase_contracts',
        'freight_quotes',
        'logistics',
      ];

      for (const table of tables) {
        const tableInfo = await queryInterface
          .describeTable(table)
          .catch(() => null);
        if (tableInfo && !tableInfo.shipment_sequence) {
          await queryInterface.addColumn(
            table,
            'shipment_sequence',
            {
              type: DataTypes.INTEGER,
              allowNull: true,
            },
            { transaction },
          );
        }
      }

      await transaction.commit();
    } catch (err) {
      await transaction.rollback();
      throw err;
    }
  }

  async function down(queryInterface: QueryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const tables = [
        'sales_contract_shipments',
        'purchase_contract_shipments',
        'purchase_contracts',
        'freight_quotes',
        'logistics',
      ];

      for (const table of tables) {
        const tableInfo = await queryInterface
          .describeTable(table)
          .catch(() => null);
        if (tableInfo && tableInfo.shipment_sequence) {
          await queryInterface.removeColumn(table, 'shipment_sequence', {
            transaction,
          });
        }
      }

      await transaction.commit();
    } catch (err) {
      await transaction.rollback();
      throw err;
    }
  }
  return { up, down };
})();

const _phase_53 = (() => {
  const phase = '53';
  const name = 'Add manual ready override fields to sales_contract_shipments';

  async function up(queryInterface: QueryInterface): Promise<void> {
    const table = 'sales_contract_shipments';

    await queryInterface
      .addColumn(table, 'manual_ready_override', {
        type: DataTypes.BOOLEAN,
        allowNull: true,
        defaultValue: null,
      })
      .catch(() => {});

    await queryInterface
      .addColumn(table, 'manual_ready_by', {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
      })
      .catch(() => {});

    await queryInterface
      .addColumn(table, 'manual_ready_at', {
        type: DataTypes.DATE,
        allowNull: true,
      })
      .catch(() => {});

    await queryInterface
      .addColumn(table, 'manual_ready_reason', {
        type: DataTypes.TEXT,
        allowNull: true,
      })
      .catch(() => {});
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    const table = 'sales_contract_shipments';
    await queryInterface
      .removeColumn(table, 'manual_ready_override')
      .catch(() => {});
    await queryInterface.removeColumn(table, 'manual_ready_by').catch(() => {});
    await queryInterface.removeColumn(table, 'manual_ready_at').catch(() => {});
    await queryInterface
      .removeColumn(table, 'manual_ready_reason')
      .catch(() => {});
  }
  return { up, down };
})();

const _phase_54 = (() => {
  const phase = '54';
  const name = 'Preserve shipment execution status';

  async function up(queryInterface: QueryInterface): Promise<void> {
    await queryInterface.sequelize.query('SELECT 1');
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    await queryInterface.sequelize.query('SELECT 1');
  }
  return { up, down };
})();

const _phase_57 = (() => {
  const phase = '57';
  const name = 'create loading execution records for shipment execution';

  async function up(queryInterface: QueryInterface): Promise<void> {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.sequelize.query(
        'ALTER TABLE cargo_loading ALTER COLUMN truck_no DROP NOT NULL',
        { transaction },
      );
      await queryInterface.sequelize.query(
        `CREATE UNIQUE INDEX IF NOT EXISTS uq_cargo_loading_pending_shipment
         ON cargo_loading (shipment_id)
         WHERE truck_no IS NULL`,
        { transaction },
      );
      await queryInterface.sequelize.query(
        `CREATE TABLE IF NOT EXISTS shipment_stuffings (
          id SERIAL PRIMARY KEY,
          company_id INTEGER NULL,
          shipment_id INTEGER NOT NULL UNIQUE,
          sales_contract_id INTEGER NULL,
          stuffing_status VARCHAR(50) NOT NULL DEFAULT 'Draft',
          execution_status VARCHAR(50) NOT NULL DEFAULT 'Draft',
          warehouse_status VARCHAR(50) NOT NULL DEFAULT 'Pending',
          loading_status VARCHAR(50) NOT NULL DEFAULT 'Pending',
          auto_populated_data JSONB NULL,
          stuffing_date DATE NULL,
          stuffing_start_time VARCHAR(50) NULL,
          stuffing_end_time VARCHAR(50) NULL,
          stuffing_location VARCHAR(255) NULL,
          supervisor VARCHAR(255) NULL,
          operator VARCHAR(255) NULL,
          loading_date DATE NULL,
          actual_loading_weight DECIMAL(12, 2) DEFAULT 0,
          gross_weight DECIMAL(12, 2) DEFAULT 0,
          net_weight DECIMAL(12, 2) DEFAULT 0,
          freight_overrides JSONB NULL,
          containers JSONB DEFAULT '[]'::jsonb,
          trucks JSONB DEFAULT '[]'::jsonb,
          attachments JSONB DEFAULT '[]'::jsonb,
          remarks TEXT NULL,
          completed_at TIMESTAMP WITH TIME ZONE NULL,
          created_by INTEGER NULL,
          updated_by INTEGER NULL,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        )`,
        { transaction },
      );
      await queryInterface.sequelize.query(
        `DO $$
         BEGIN
           IF NOT EXISTS (
             SELECT 1 FROM pg_constraint
             WHERE conname = 'fk_shipment_stuffings_shipment'
               AND conrelid = 'shipment_stuffings'::regclass
           ) THEN
             ALTER TABLE shipment_stuffings
               ADD CONSTRAINT fk_shipment_stuffings_shipment
               FOREIGN KEY (shipment_id)
               REFERENCES sales_contract_shipments(id) ON DELETE CASCADE;
           END IF;
           IF NOT EXISTS (
             SELECT 1 FROM pg_constraint
             WHERE conname = 'fk_shipment_stuffings_sales_contract'
               AND conrelid = 'shipment_stuffings'::regclass
           ) THEN
             ALTER TABLE shipment_stuffings
               ADD CONSTRAINT fk_shipment_stuffings_sales_contract
               FOREIGN KEY (sales_contract_id)
               REFERENCES sales_contracts(id) ON DELETE SET NULL;
           END IF;
         END $$`,
        { transaction },
      );
      await queryInterface.sequelize.query(
        `INSERT INTO shipment_stuffings (
           company_id, shipment_id, sales_contract_id, stuffing_status,
           execution_status, auto_populated_data, remarks
         )
         SELECT COALESCE(s.company_id, sc.company_id), s.id, s.sales_contract_id,
                'Draft', 'Draft', '{}'::jsonb,
                'Legacy Executed shipment; verify execution details.'
         FROM sales_contract_shipments s
         LEFT JOIN sales_contracts sc ON sc.id = s.sales_contract_id
         WHERE s.status = 'Executed'
         ON CONFLICT (shipment_id) DO NOTHING`,
        { transaction },
      );
      await queryInterface.sequelize.query(
        `INSERT INTO cargo_loading (
           company_id, business_transaction_id, cargo_availability_id,
           shipment_allocation_id, shipment_id, loading_date, truck_no,
           loaded_qty, status, timeline, remarks, created_at, updated_at
         )
         SELECT COALESCE(s.company_id, sc.company_id), s.business_transaction_id,
                allocation.cargo_availability_id, allocation.id, s.id,
                s.shipment_date, NULL, 0, 'Draft',
                jsonb_build_array(jsonb_build_object(
                  'stage', 'Draft',
                  'timestamp', NOW(),
                  'user', 'System',
                  'remarks', 'Created from a legacy Executed shipment; verify before loading.'
                )),
                'Legacy Executed shipment; verify execution details.',
                NOW(), NOW()
         FROM sales_contract_shipments s
         LEFT JOIN sales_contracts sc ON sc.id = s.sales_contract_id
         LEFT JOIN LATERAL (
           SELECT csa.id, csa.cargo_availability_id
           FROM cargo_shipment_allocations csa
           WHERE csa.shipment_id = s.id AND csa.status = 'Active'
           ORDER BY csa.created_at ASC
           LIMIT 1
         ) allocation ON TRUE
         WHERE s.status = 'Executed'
           AND NOT EXISTS (
             SELECT 1 FROM cargo_loading cl WHERE cl.shipment_id = s.id
           )
         ON CONFLICT DO NOTHING`,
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
      const [pendingRows] = await queryInterface.sequelize.query(
        'SELECT id FROM cargo_loading WHERE truck_no IS NULL LIMIT 1',
        { transaction },
      );
      if (pendingRows.length > 0) {
        throw new Error(
          'Cannot restore truck_no NOT NULL while pending execution records exist.',
        );
      }
      await queryInterface.sequelize.query(
        'DROP INDEX IF EXISTS uq_cargo_loading_pending_shipment',
        { transaction },
      );
      await queryInterface.sequelize.query(
        `ALTER TABLE shipment_stuffings
           DROP CONSTRAINT IF EXISTS fk_shipment_stuffings_sales_contract,
           DROP CONSTRAINT IF EXISTS fk_shipment_stuffings_shipment`,
        { transaction },
      );
      await queryInterface.sequelize.query(
        'ALTER TABLE cargo_loading ALTER COLUMN truck_no SET NOT NULL',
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

const _phase_58 = (() => {
  const phase = '58';
  const name = 'add stuffing and shipment execution lifecycle';

  async function up(queryInterface: QueryInterface): Promise<void> {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.sequelize.query(
        `ALTER TABLE shipment_stuffings
           ADD COLUMN IF NOT EXISTS warehouse_status VARCHAR(50) NOT NULL DEFAULT 'Pending',
           ADD COLUMN IF NOT EXISTS loading_status VARCHAR(50) NOT NULL DEFAULT 'Pending',
           ADD COLUMN IF NOT EXISTS loading_start_time VARCHAR(50) NULL,
           ADD COLUMN IF NOT EXISTS loading_end_time VARCHAR(50) NULL,
           ADD COLUMN IF NOT EXISTS operator VARCHAR(255) NULL`,
        { transaction },
      );
      await queryInterface.sequelize.query(
        `ALTER TABLE cargo_loading
           ADD COLUMN IF NOT EXISTS warehouse_status VARCHAR(50) NOT NULL DEFAULT 'Pending',
           ADD COLUMN IF NOT EXISTS loading_start_time VARCHAR(50) NULL,
           ADD COLUMN IF NOT EXISTS loading_end_time VARCHAR(50) NULL,
           ADD COLUMN IF NOT EXISTS operator VARCHAR(255) NULL;
         ALTER TABLE cargo_loading ALTER COLUMN status SET DEFAULT 'Pending'`,
        { transaction },
      );
      await queryInterface.sequelize.query(
        `UPDATE sales_contract_shipments
         SET execution_status = CASE
           WHEN status IN ('Completed', 'Delivered') THEN 'Completed'
           WHEN status = 'Dispatched' THEN 'Dispatched'
           WHEN status = 'Executed' THEN 'Pending'
           ELSE NULL
         END
         WHERE execution_status IS NULL`,
        { transaction },
      );
      await queryInterface.sequelize.query(
        `UPDATE shipment_stuffings
         SET execution_status = CASE
           WHEN stuffing_status = 'Completed' THEN 'Stuffing Completed'
           ELSE 'Pending'
         END,
         warehouse_status = COALESCE(NULLIF(warehouse_status, ''), 'Pending'),
         loading_status = CASE
           WHEN stuffing_status = 'Completed' THEN 'Loading Completed'
           ELSE 'Pending'
         END
         WHERE execution_status IN ('Draft', 'Stuffed')`,
        { transaction },
      );
      await queryInterface.sequelize.query(
        `UPDATE cargo_loading
         SET warehouse_status = CASE
           WHEN status IN ('Dispatched', 'Reached Destination', 'Unloaded', 'Verified', 'Completed')
             THEN 'Completed'
           WHEN status IN ('Loading Started', 'Loading Completed', 'Weighment Out')
             THEN 'In Progress'
           ELSE 'Pending'
         END`,
        { transaction },
      );
      await queryInterface.sequelize.query(
        `UPDATE sales_contract_shipments s
         SET execution_status = CASE
           WHEN (
             SELECT cl.status FROM cargo_loading cl
             WHERE cl.shipment_id = s.id
             ORDER BY cl.created_at DESC LIMIT 1
           ) = 'Draft' THEN 'Pending'
           ELSE (
             SELECT cl.status FROM cargo_loading cl
             WHERE cl.shipment_id = s.id
             ORDER BY cl.created_at DESC LIMIT 1
           )
         END
         WHERE s.status IN ('Executed', 'Dispatched', 'Completed')
           AND EXISTS (SELECT 1 FROM cargo_loading cl WHERE cl.shipment_id = s.id)`,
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
        `ALTER TABLE cargo_loading
           DROP COLUMN IF EXISTS warehouse_status,
           DROP COLUMN IF EXISTS loading_start_time,
           DROP COLUMN IF EXISTS loading_end_time,
           DROP COLUMN IF EXISTS operator;
         ALTER TABLE shipment_stuffings
           DROP COLUMN IF EXISTS warehouse_status,
           DROP COLUMN IF EXISTS loading_status,
           DROP COLUMN IF EXISTS loading_start_time,
           DROP COLUMN IF EXISTS loading_end_time,
             DROP COLUMN IF EXISTS operator`,
        { transaction },
      );
      await queryInterface.sequelize.query(
        "ALTER TABLE cargo_loading ALTER COLUMN status SET DEFAULT 'Draft'",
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

const _phase_64 = (() => {
  const phase = '64';
  const name = 'shipment-route-mapping';

  async function up(queryInterface: QueryInterface): Promise<void> {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      // 1. Add origin and destination columns to sales_contract_shipments if not present

      // 2. Create index for fast lookups
      await queryInterface.sequelize.query(
        `CREATE INDEX IF NOT EXISTS idx_sc_shipments_origin ON sales_contract_shipments(origin);`,
        { transaction },
      );
      await queryInterface.sequelize.query(
        `CREATE INDEX IF NOT EXISTS idx_sc_shipments_destination ON sales_contract_shipments(destination);`,
        { transaction },
      );

      // 3. Backfill destination from sales_contracts (destination_location_name OR port_of_discharge)
      await queryInterface.sequelize.query(
        `UPDATE sales_contract_shipments s
         SET destination = COALESCE(sc.destination_location_name, sc.port_of_discharge)
         FROM sales_contracts sc
         WHERE s.sales_contract_id = sc.id
           AND s.destination IS NULL
           AND (sc.destination_location_name IS NOT NULL OR sc.port_of_discharge IS NOT NULL);`,
        { transaction },
      );

      // 4. Backfill origin from purchase_contracts via purchase_contract_shipments
      await queryInterface.sequelize.query(
        `UPDATE sales_contract_shipments s
         SET origin = pc.place_of_loading
         FROM purchase_contract_shipments pcs
         JOIN purchase_contracts pc ON pc.id = pcs.purchase_contract_id
         WHERE s.id = pcs.shipment_id
           AND s.origin IS NULL
           AND pc.place_of_loading IS NOT NULL;`,
        { transaction },
      );

      // 5. Backfill origin from purchase_contracts via sales_contract_id (fallback)
      await queryInterface.sequelize.query(
        `UPDATE sales_contract_shipments s
         SET origin = pc.place_of_loading
         FROM purchase_contracts pc
         WHERE s.sales_contract_id = pc.sales_contract_id
           AND s.origin IS NULL
           AND pc.place_of_loading IS NOT NULL;`,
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
        `DROP INDEX IF EXISTS idx_sc_shipments_origin;`,
        { transaction },
      );
      await queryInterface.sequelize.query(
        `DROP INDEX IF EXISTS idx_sc_shipments_destination;`,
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

const _phase_71 = (() => {
  const phase = '71';
  const name = 'add-delivery-place-required-to-shipment-types';

  async function up(queryInterface: QueryInterface): Promise<void> {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      // Default FCA and FAS to false for Delivery Place requirement
      await queryInterface.sequelize.query(
        `UPDATE shipment_types
         SET purchase_contract_delivery_place_required = false,
             sales_contract_delivery_place_required = false
         WHERE UPPER(code) IN ('FCA', 'FAS');`,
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
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }
  return { up, down };
})();

const _phase_72 = (() => {
  const phase = '72';
  const name = 'Add Freight Allocation Status To Shipments';

  async function up(queryInterface: QueryInterface): Promise<void> {
    const sequelize = queryInterface.sequelize;

    // 1. Add freight_allocation_status to sales_contract_shipments if it doesn't exist

    // 2. Set 'Yes' for shipments linked to Purchase Contracts where purchase_contract_delivery_place_required = false
    await sequelize.query(`
      UPDATE sales_contract_shipments scs
      SET freight_allocation_status = 'Yes'
      FROM purchase_contract_shipments pcs
      JOIN purchase_contracts pc ON pc.id = pcs.purchase_contract_id
      JOIN shipment_types st ON st.id = pc.shipment_type_id
      WHERE scs.id = pcs.shipment_id
        AND st.purchase_contract_delivery_place_required = false;
    `);

    // 3. Set 'Yes' for shipments linked to Sales Contracts where purchase_contract_delivery_place_required = false
    await sequelize.query(`
      UPDATE sales_contract_shipments scs
      SET freight_allocation_status = 'Yes'
      FROM sales_contracts sc
      JOIN shipment_types st ON st.id = sc.shipment_type_id
      WHERE scs.sales_contract_id = sc.id
        AND st.purchase_contract_delivery_place_required = false;
    `);
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    const sequelize = queryInterface.sequelize;
  }
  return { up, down };
})();

const _phase_76 = (() => {
  const phase = '76';
  const name = 'increase shipment stuffing weight precision to three decimals';

  async function up(queryInterface: QueryInterface): Promise<void> {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.sequelize.query(
        `ALTER TABLE shipment_stuffings
           ALTER COLUMN gross_weight TYPE DECIMAL(12, 3)
             USING gross_weight::DECIMAL(12, 3),
           ALTER COLUMN net_weight TYPE DECIMAL(12, 3)
             USING net_weight::DECIMAL(12, 3)`,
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
        `ALTER TABLE shipment_stuffings
           ALTER COLUMN gross_weight TYPE DECIMAL(12, 2)
             USING gross_weight::DECIMAL(12, 2),
           ALTER COLUMN net_weight TYPE DECIMAL(12, 2)
             USING net_weight::DECIMAL(12, 2)`,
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

const _phase_93 = (() => {
  const phase = '93';
  const name = 'add shipment downtime records';

  async function up(queryInterface: QueryInterface): Promise<void> {
    await queryInterface.sequelize.query(`
      ALTER TABLE shipment_stuffings
      ADD COLUMN IF NOT EXISTS downtime_records JSONB NOT NULL DEFAULT '[]'::jsonb;
    `);
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    await queryInterface.sequelize.query(`
      ALTER TABLE shipment_stuffings
      DROP COLUMN IF EXISTS downtime_records;
    `);
  }
  return { up, down };
})();

export async function up(queryInterface: QueryInterface): Promise<void> {
  await _phase_42.up(queryInterface);
  await _phase_53.up(queryInterface);
  await _phase_54.up(queryInterface);
  await _phase_57.up(queryInterface);
  await _phase_58.up(queryInterface);
  await _phase_64.up(queryInterface);
  await _phase_71.up(queryInterface);
  await _phase_72.up(queryInterface);
  await _phase_76.up(queryInterface);
  await _phase_93.up(queryInterface);
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  let hasError = false;
  let firstError: any;
  try {
    await (_phase_93.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_76.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_72.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_71.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_64.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_58.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_57.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_54.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_53.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_42.down as (queryInterface: QueryInterface) => Promise<void>)(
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
