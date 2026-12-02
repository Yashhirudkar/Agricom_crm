import { QueryInterface, DataTypes, QueryTypes } from 'sequelize';
import {
  DEFAULT_TRUCK_CAPACITIES,
  normalizeTruckCapacity,
  canonicalCapacityKey,
} from '../common/utils/truck-capacity.util';

export const phase = '22';
export const name = 'Freight and logistics (consolidated)';

const _phase_37 = (() => {
  const phase = '37';
  const name = 'add-freight-container-rates';

  async function up(queryInterface: QueryInterface): Promise<void> {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      // 1. Create freight_quote_container_rates table
      await queryInterface.createTable(
        'freight_quote_container_rates',
        {
          id: {
            type: DataTypes.INTEGER,
            autoIncrement: true,
            primaryKey: true,
          },
          quote_id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: { model: 'freight_quotes', key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
          },
          container_type: {
            type: DataTypes.STRING(50),
            allowNull: false,
          },
          container_size: {
            type: DataTypes.STRING(50),
            allowNull: false,
          },
          freight_amount: {
            type: DataTypes.DECIMAL(15, 4),
            allowNull: false,
            defaultValue: 0,
          },
          created_at: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW,
          },
          updated_at: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW,
          },
          deleted_at: {
            type: DataTypes.DATE,
            allowNull: true,
          },
        },
        { transaction },
      );

      // 2. Add container_rate_id to freight_quote_charges
      await queryInterface.addColumn(
        'freight_quote_charges',
        'container_rate_id',
        {
          type: DataTypes.INTEGER,
          allowNull: true, // true for backward compatibility
          references: { model: 'freight_quote_container_rates', key: 'id' },
          onUpdate: 'CASCADE',
          onDelete: 'CASCADE',
        },
        { transaction },
      );

      // 3. Optional: Make freight_quotes container/freight fields nullable since they are moving
      // We will just leave them as they are for backward compatibility,
      // but future entries might have them null if we change the model.
      // However, the model has AllowNull(true) for container_type and container_size already.
      // freight_amount is AllowNull(false), we can keep it as 0 for multi-rate quotes.

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.removeColumn(
        'freight_quote_charges',
        'container_rate_id',
        { transaction },
      );
      await queryInterface.dropTable('freight_quote_container_rates', {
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

const _phase_38 = (() => {
  const phase = '38';
  const name = 'add-direct-freight-quotes';

  async function up(queryInterface: QueryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.changeColumn(
        'freight_quotes',
        'logistics_id',
        {
          type: DataTypes.INTEGER,
          allowNull: true,
        },
        { transaction },
      );

      await queryInterface.addColumn(
        'freight_quotes',
        'is_direct',
        {
          type: DataTypes.BOOLEAN,
          allowNull: false,
          defaultValue: false,
        },
        { transaction },
      );

      await queryInterface.addColumn(
        'freight_quotes',
        'product_id',
        {
          type: DataTypes.INTEGER,
          allowNull: true,
          references: { model: 'products', key: 'id' },
          onUpdate: 'CASCADE',
          onDelete: 'SET NULL',
        },
        { transaction },
      );

      await queryInterface.addColumn(
        'freight_quotes',
        'loading_point',
        {
          type: DataTypes.STRING(255),
          allowNull: true,
        },
        { transaction },
      );

      await queryInterface.addColumn(
        'freight_quotes',
        'destination',
        {
          type: DataTypes.STRING(255),
          allowNull: true,
        },
        { transaction },
      );

      await transaction.commit();
    } catch (err) {
      await transaction.rollback();
      throw err;
    }
  }

  async function down(queryInterface: QueryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.removeColumn('freight_quotes', 'destination', {
        transaction,
      });
      await queryInterface.removeColumn('freight_quotes', 'loading_point', {
        transaction,
      });
      await queryInterface.removeColumn('freight_quotes', 'product_id', {
        transaction,
      });
      await queryInterface.removeColumn('freight_quotes', 'is_direct', {
        transaction,
      });

      // Note: Reverting logistics_id to allowNull: false might fail if there are direct quotes,
      // so in a real rollback we'd either delete direct quotes or assign them a dummy logistics_id.
      await queryInterface.changeColumn(
        'freight_quotes',
        'logistics_id',
        {
          type: DataTypes.INTEGER,
          allowNull: false,
        },
        { transaction },
      );

      await transaction.commit();
    } catch (err) {
      await transaction.rollback();
      throw err;
    }
  }
  return { up, down };
})();

const _phase_41 = (() => {
  const phase = '41';
  const name = 'add-freight-routes-and-rates';

  async function up(queryInterface: QueryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.createTable(
        'freight_routes',
        {
          id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
          },
          quote_id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: {
              model: 'freight_quotes',
              key: 'id',
            },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
          },
          origin: {
            type: DataTypes.STRING(255),
            allowNull: false,
          },
          destination: {
            type: DataTypes.STRING(255),
            allowNull: false,
          },
          created_at: {
            type: DataTypes.DATE,
            allowNull: false,
          },
          updated_at: {
            type: DataTypes.DATE,
            allowNull: false,
          },
          deleted_at: {
            type: DataTypes.DATE,
            allowNull: true,
          },
        },
        { transaction },
      );

      await queryInterface.createTable(
        'freight_rates',
        {
          id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
          },
          route_id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: {
              model: 'freight_routes',
              key: 'id',
            },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
          },
          partner_id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: {
              model: 'partners',
              key: 'id',
            },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
          },
          equipment: {
            type: DataTypes.STRING(100),
            allowNull: true,
          },
          transit_days: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0,
          },
          currency: {
            type: DataTypes.STRING(10),
            allowNull: false,
            defaultValue: 'INR',
          },
          amount: {
            type: DataTypes.DECIMAL(15, 2),
            allowNull: false,
          },
          valid_till: {
            type: DataTypes.DATE,
            allowNull: true,
          },
          status: {
            type: DataTypes.STRING(50),
            allowNull: false,
            defaultValue: 'Active',
          },
          created_at: {
            type: DataTypes.DATE,
            allowNull: false,
          },
          updated_at: {
            type: DataTypes.DATE,
            allowNull: false,
          },
          deleted_at: {
            type: DataTypes.DATE,
            allowNull: true,
          },
        },
        { transaction },
      );

      await transaction.commit();
    } catch (err) {
      await transaction.rollback();
      throw err;
    }
  }

  async function down(queryInterface: QueryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.dropTable('freight_rates', { transaction });
      await queryInterface.dropTable('freight_routes', { transaction });
      await transaction.commit();
    } catch (err) {
      await transaction.rollback();
      throw err;
    }
  }
  return { up, down };
})();

const _phase_44 = (() => {
  const phase = '44';
  const name = 'allow-direct-freight-quotes-without-seller';

  async function up(queryInterface: QueryInterface) {
    await queryInterface.changeColumn('freight_quotes', 'seller_id', {
      type: DataTypes.INTEGER,
      allowNull: true,
    });
  }

  async function down(queryInterface: QueryInterface) {
    await queryInterface.changeColumn('freight_quotes', 'seller_id', {
      type: DataTypes.INTEGER,
      allowNull: false,
    });
  }
  return { up, down };
})();

const _phase_45 = (() => {
  const phase = '45';
  const name = 'make-validity-date-nullable';

  async function up(queryInterface: QueryInterface) {
    await queryInterface.changeColumn('freight_quotes', 'validity_date', {
      type: DataTypes.DATEONLY,
      allowNull: true,
    });
  }

  async function down(queryInterface: QueryInterface) {
    await queryInterface.changeColumn('freight_quotes', 'validity_date', {
      type: DataTypes.DATEONLY,
      allowNull: false,
    });
  }
  return { up, down };
})();

const _phase_52 = (() => {
  const phase = '52';
  const name = 'add-freight-required-to-purchase-contracts';

  async function up(queryInterface: QueryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const pcTableInfo: any =
        await queryInterface.describeTable('purchase_contracts');
      if (!pcTableInfo.freight_required) {
        await queryInterface.addColumn(
          'purchase_contracts',
          'freight_required',
          {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false,
          },
          { transaction },
        );
      }

      const logTableInfo: any = await queryInterface.describeTable('logistics');
      if (!logTableInfo.purchase_contract_id) {
        await queryInterface.addColumn(
          'logistics',
          'purchase_contract_id',
          {
            type: DataTypes.INTEGER,
            allowNull: true,
            references: { model: 'purchase_contracts', key: 'id' },
            onDelete: 'SET NULL',
            onUpdate: 'CASCADE',
          },
          { transaction },
        );
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  async function down(queryInterface: QueryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.removeColumn('logistics', 'purchase_contract_id', {
        transaction,
      });
      await queryInterface.removeColumn(
        'purchase_contracts',
        'freight_required',
        {
          transaction,
        },
      );
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }
  return { up, down };
})();

const _phase_61 = (() => {
  const phase = '61';
  const name = 'shipment-based-freight-quotes';

  async function up(queryInterface: QueryInterface): Promise<void> {
    const sequelize = queryInterface.sequelize;
    const transaction = await sequelize.transaction();
    try {
      // 1. Add shipment_id and purchase_contract_id columns to freight_quotes
      await sequelize.query(
        `
        ALTER TABLE freight_quotes
        ADD COLUMN IF NOT EXISTS shipment_id INTEGER REFERENCES sales_contract_shipments(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS purchase_contract_id INTEGER REFERENCES purchase_contracts(id) ON DELETE SET NULL;
      `,
        { transaction },
      );

      // 2. Add indexes for fast lookup and relational integrity
      await sequelize.query(
        `
        CREATE INDEX IF NOT EXISTS idx_freight_quotes_shipment_id ON freight_quotes(shipment_id);
        CREATE INDEX IF NOT EXISTS idx_freight_quotes_purchase_contract_id ON freight_quotes(purchase_contract_id);
      `,
        { transaction },
      );

      // 3. Backfill purchase_contract_id from logistics if available
      await sequelize.query(
        `
        UPDATE freight_quotes fq
        SET purchase_contract_id = l.purchase_contract_id
        FROM logistics l
        WHERE fq.logistics_id = l.id
          AND fq.purchase_contract_id IS NULL
          AND l.purchase_contract_id IS NOT NULL;
      `,
        { transaction },
      );

      // 4. Backfill shipment_id where unambiguous (e.g. 1 shipment linked to purchase contract or logistics)
      await sequelize.query(
        `
        UPDATE freight_quotes fq
        SET shipment_id = pcs.shipment_id
        FROM purchase_contract_shipments pcs
        WHERE fq.shipment_id IS NULL
          AND fq.purchase_contract_id IS NOT NULL
          AND fq.purchase_contract_id = pcs.purchase_contract_id
          AND (
            SELECT COUNT(*) 
            FROM purchase_contract_shipments pcs2 
            WHERE pcs2.purchase_contract_id = fq.purchase_contract_id
          ) = 1;
      `,
        { transaction },
      );

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    const sequelize = queryInterface.sequelize;
    const transaction = await sequelize.transaction();
    try {
      await sequelize.query(
        `
        DROP INDEX IF EXISTS idx_freight_quotes_purchase_contract_id;
        DROP INDEX IF EXISTS idx_freight_quotes_shipment_id;
        ALTER TABLE freight_quotes
        DROP COLUMN IF EXISTS shipment_id,
        DROP COLUMN IF EXISTS purchase_contract_id;
      `,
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

const _phase_83 = (() => {
  const phase = '83';
  const name = 'dynamic-freight-rule-engine';

  async function up(queryInterface: QueryInterface): Promise<void> {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      // 1. Add metadata columns to shipment_types table

      // 2. Seed / update standard metadata for existing shipment types based on specifications
      // Stage 1: Pickup Location
      await queryInterface.sequelize.query(
        `UPDATE shipment_types
         SET stage_order = 1,
             location_type = 'Pickup Location'
         WHERE UPPER(code) IN ('FCA', 'EXW');`,
        { transaction },
      );

      // Stage 2: Port of Loading (POL)
      await queryInterface.sequelize.query(
        `UPDATE shipment_types
         SET stage_order = 2,
             location_type = 'Port of Loading (POL)'
         WHERE UPPER(code) IN ('FOB', 'FAS');`,
        { transaction },
      );

      // Stage 3: Port of Destination (POD)
      await queryInterface.sequelize.query(
        `UPDATE shipment_types
         SET stage_order = 3,
             location_type = 'Port of Destination (POD)'
         WHERE UPPER(code) IN ('CNF', 'CFR', 'CIF');`,
        { transaction },
      );

      // Stage 4: Final Destination (DAP, CPT, CIP)
      await queryInterface.sequelize.query(
        `UPDATE shipment_types
         SET stage_order = 4,
             location_type = 'Final Destination'
         WHERE UPPER(code) IN ('DAP', 'CPT', 'CIP', 'DAT', 'DPU');`,
        { transaction },
      );

      // Stage 5: Final Destination (DDP)
      await queryInterface.sequelize.query(
        `UPDATE shipment_types
         SET stage_order = 5,
             location_type = 'Final Destination'
         WHERE UPPER(code) IN ('DDP');`,
        { transaction },
      );

      // 3. Add freight tracking fields to sales_contract_shipments

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  async function down(_queryInterface: QueryInterface): Promise<void> {}
  return { up, down };
})();

const _phase_85 = (() => {
  const phase = '85';
  const name = 'replace loading points with transport details';

  async function up(queryInterface: QueryInterface): Promise<void> {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      // 1. Create transport_details table
      await queryInterface.sequelize.query(
        `CREATE TABLE IF NOT EXISTS transport_details (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          company_id INTEGER,
          enquiry_id UUID REFERENCES enquiries(id) ON DELETE CASCADE,
          sales_contract_id INTEGER REFERENCES sales_contracts(id) ON DELETE CASCADE,
          parent_id VARCHAR(100),
          sequence INTEGER NOT NULL DEFAULT 1,
          origin VARCHAR(255) NOT NULL,
          incoterm VARCHAR(100) NOT NULL,
          destination VARCHAR(255) NOT NULL,
          freight_required BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );`,
        { transaction },
      );

      // 2. Indexes for transport_details
      await queryInterface.sequelize.query(
        `CREATE INDEX IF NOT EXISTS idx_transport_details_enquiry_id ON transport_details(enquiry_id);
         CREATE INDEX IF NOT EXISTS idx_transport_details_sales_contract_id ON transport_details(sales_contract_id);
         CREATE INDEX IF NOT EXISTS idx_transport_details_parent_id ON transport_details(parent_id);
         CREATE INDEX IF NOT EXISTS idx_transport_details_company_id ON transport_details(company_id);`,
        { transaction },
      );

      // 3. Add origin column to freight_quotes if not exists
      await queryInterface.sequelize.query(
        `ALTER TABLE freight_quotes ADD COLUMN IF NOT EXISTS origin VARCHAR(255);`,
        { transaction },
      );

      // Copy loading_point to origin if loading_point exists
      try {
        await queryInterface.sequelize.query(
          `UPDATE freight_quotes 
           SET origin = loading_point 
           WHERE origin IS NULL AND loading_point IS NOT NULL;`,
          { transaction },
        );
      } catch {
        // Ignore if loading_point doesn't exist
      }

      // 4. Migrate existing Enquiries data into transport_details
      // 4a. Enquiries with destinations in enquiry_destinations
      await queryInterface.sequelize.query(
        `INSERT INTO transport_details (
          id, company_id, enquiry_id, parent_id, sequence, origin, incoterm, destination, freight_required, created_at, updated_at
        )
        SELECT 
          gen_random_uuid(),
          e.company_id,
          e.id,
          e.id::text,
          ROW_NUMBER() OVER (PARTITION BY e.id ORDER BY ed.created_at ASC),
          COALESCE(NULLIF(e.origin_port, ''), NULLIF(e.origin_city, ''), 'Origin'),
          COALESCE(NULLIF(e.shipment_type, ''), 'FOB'),
          ed.destination,
          CASE 
            WHEN UPPER(COALESCE(e.shipment_type, '')) ~* '^(CFR|CNF|CIF|CPT|CIP|DAP|DPU|DDP)' THEN true 
            ELSE false 
          END,
          NOW(),
          NOW()
        FROM enquiries e
        JOIN enquiry_destinations ed ON ed.enquiry_id = e.id
        WHERE NOT EXISTS (SELECT 1 FROM transport_details td WHERE td.enquiry_id = e.id);`,
        { transaction },
      );

      // 4b. Enquiries without enquiry_destinations rows but with destinationPort / destinationCity
      await queryInterface.sequelize.query(
        `INSERT INTO transport_details (
          id, company_id, enquiry_id, parent_id, sequence, origin, incoterm, destination, freight_required, created_at, updated_at
        )
        SELECT 
          gen_random_uuid(),
          e.company_id,
          e.id,
          e.id::text,
          1,
          COALESCE(NULLIF(e.origin_port, ''), NULLIF(e.origin_city, ''), 'Origin'),
          COALESCE(NULLIF(e.shipment_type, ''), 'FOB'),
          COALESCE(NULLIF(e.destination_country, ''), NULLIF(e.destination_port, ''), NULLIF(e.destination_city, ''), 'Destination'),
          CASE 
            WHEN UPPER(COALESCE(e.shipment_type, '')) ~* '^(CFR|CNF|CIF|CPT|CIP|DAP|DPU|DDP)' THEN true 
            ELSE false 
          END,
          NOW(),
          NOW()
        FROM enquiries e
        WHERE (NULLIF(e.destination_country, '') IS NOT NULL OR NULLIF(e.destination_port, '') IS NOT NULL OR NULLIF(e.destination_city, '') IS NOT NULL)
          AND NOT EXISTS (SELECT 1 FROM transport_details td WHERE td.enquiry_id = e.id);`,
        { transaction },
      );

      // 5. Migrate existing Sales Contracts into transport_details
      await queryInterface.sequelize.query(
        `INSERT INTO transport_details (
          id, company_id, sales_contract_id, parent_id, sequence, origin, incoterm, destination, freight_required, created_at, updated_at
        )
        SELECT 
          gen_random_uuid(),
          sc.company_id,
          sc.id,
          sc.id::text,
          1,
          COALESCE(NULLIF(sc.origin_location_name, ''), NULLIF(sc.port_of_loading, ''), NULLIF(sc.origin_country, ''), 'Origin'),
          COALESCE(NULLIF(st.code, ''), NULLIF(st.name, ''), 'FOB'),
          COALESCE(NULLIF(sc.destination_location_name, ''), NULLIF(sc.port_of_discharge, ''), NULLIF(sc.enquiry_destination, ''), 'Destination'),
          CASE 
            WHEN UPPER(COALESCE(st.code, st.name, '')) ~* '^(CFR|CNF|CIF|CPT|CIP|DAP|DPU|DDP)' THEN true 
            ELSE false 
          END,
          NOW(),
          NOW()
        FROM sales_contracts sc
        LEFT JOIN shipment_types st ON sc.shipment_type_id = st.id
        WHERE NOT EXISTS (SELECT 1 FROM transport_details td WHERE td.sales_contract_id = sc.id);`,
        { transaction },
      );

      // 6. Safely drop enquiry_loading_points table
      await queryInterface.sequelize.query(
        `DROP TABLE IF EXISTS enquiry_loading_points CASCADE;`,
        { transaction },
      );

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  async function down(_queryInterface: QueryInterface): Promise<void> {
    // Retain data for backward compatibility
  }
  return { up, down };
})();

const _phase_86 = (() => {
  const phase = '86';
  const name = 'dynamic-incoterm-sequence';

  async function up(queryInterface: QueryInterface): Promise<void> {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      // 1. Add sequence column to shipment_types table

      // 2. Set Incoterm Master sequence numbers as single source of truth
      // EXW = 1
      await queryInterface.sequelize.query(
        `UPDATE shipment_types
         SET sequence = 1, stage_order = 1
         WHERE UPPER(code) = 'EXW' OR UPPER(name) LIKE 'EXW%';`,
        { transaction },
      );

      // FCA = 2
      await queryInterface.sequelize.query(
        `UPDATE shipment_types
         SET sequence = 2, stage_order = 2
         WHERE UPPER(code) = 'FCA' OR UPPER(name) LIKE 'FCA%';`,
        { transaction },
      );

      // FAS = 3
      await queryInterface.sequelize.query(
        `UPDATE shipment_types
         SET sequence = 3, stage_order = 3
         WHERE UPPER(code) = 'FAS' OR UPPER(name) LIKE 'FAS%';`,
        { transaction },
      );

      // FOB = 4
      await queryInterface.sequelize.query(
        `UPDATE shipment_types
         SET sequence = 4, stage_order = 4
         WHERE UPPER(code) = 'FOB' OR UPPER(name) LIKE 'FOB%';`,
        { transaction },
      );

      // CFR (CNF) = 5
      await queryInterface.sequelize.query(
        `UPDATE shipment_types
         SET sequence = 5, stage_order = 5
         WHERE UPPER(code) IN ('CFR', 'CNF') OR UPPER(name) LIKE 'CFR%' OR UPPER(name) LIKE 'CNF%';`,
        { transaction },
      );

      // CIF = 6
      await queryInterface.sequelize.query(
        `UPDATE shipment_types
         SET sequence = 6, stage_order = 6
         WHERE UPPER(code) = 'CIF' OR UPPER(name) LIKE 'CIF%';`,
        { transaction },
      );

      // CPT = 7
      await queryInterface.sequelize.query(
        `UPDATE shipment_types
         SET sequence = 7, stage_order = 7
         WHERE UPPER(code) = 'CPT' OR UPPER(name) LIKE 'CPT%';`,
        { transaction },
      );

      // CIP = 8
      await queryInterface.sequelize.query(
        `UPDATE shipment_types
         SET sequence = 8, stage_order = 8
         WHERE UPPER(code) = 'CIP' OR UPPER(name) LIKE 'CIP%';`,
        { transaction },
      );

      // DAP = 9
      await queryInterface.sequelize.query(
        `UPDATE shipment_types
         SET sequence = 9, stage_order = 9
         WHERE UPPER(code) = 'DAP' OR UPPER(name) LIKE 'DAP%';`,
        { transaction },
      );

      // DPU = 10 (and DAT = 10)
      await queryInterface.sequelize.query(
        `UPDATE shipment_types
         SET sequence = 10, stage_order = 10
         WHERE UPPER(code) IN ('DPU', 'DAT') OR UPPER(name) LIKE 'DPU%' OR UPPER(name) LIKE 'DAT%';`,
        { transaction },
      );

      // DDP = 11
      await queryInterface.sequelize.query(
        `UPDATE shipment_types
         SET sequence = 11, stage_order = 11
         WHERE UPPER(code) = 'DDP' OR UPPER(name) LIKE 'DDP%';`,
        { transaction },
      );

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  async function down(_queryInterface: QueryInterface): Promise<void> {}
  return { up, down };
})();

const _phase_89 = (() => {
  const phase = '89';
  const name = 'optimize-currencies-and-indexes';

  async function up(queryInterface: QueryInterface): Promise<void> {
    const sequelize = queryInterface.sequelize;

    // 1. Drop all duplicate unique constraints matching currencies_code_key%
    await sequelize.query(`
      DO $$
      DECLARE
        r RECORD;
      BEGIN
        FOR r IN (
          SELECT conname 
          FROM pg_constraint 
          WHERE conrelid = 'currencies'::regclass 
            AND conname LIKE 'currencies_code_key%'
        ) LOOP
          EXECUTE 'ALTER TABLE currencies DROP CONSTRAINT IF EXISTS "' || r.conname || '"';
        END LOOP;
      END $$;
    `);

    // 2. Ensure a clean unique constraint on code exists
    await sequelize.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint 
          WHERE conrelid = 'currencies'::regclass AND conname = 'currencies_code_unique'
        ) THEN
          ALTER TABLE currencies ADD CONSTRAINT currencies_code_unique UNIQUE (code);
        END IF;
      END $$;
    `);

    // 3. Create composite index on (status, code) for fast status filtering and code sorting
    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_currencies_status_code ON currencies (status, code);
    `);
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    const sequelize = queryInterface.sequelize;
    await sequelize.query(`DROP INDEX IF EXISTS idx_currencies_status_code;`);
  }
  return { up, down };
})();

const _phase_90 = (() => {
  const phase = '90';
  const name = 'normalize-truck-capacity';

  async function up(queryInterface: QueryInterface): Promise<void> {
    const sequelize = queryInterface.sequelize;

    // 1. Clean up, normalize, and deduplicate equipment_options for TRUCK_CAPACITY
    try {
      const [rows]: any = await sequelize.query(`
        SELECT id, category, value, display_order, is_active, company_id
        FROM equipment_options
        WHERE UPPER(category) = 'TRUCK_CAPACITY'
        ORDER BY id ASC
      `);

      if (Array.isArray(rows) && rows.length > 0) {
        const seen = new Set<string>();
        for (const row of rows) {
          const norm = normalizeTruckCapacity(row.value);
          const key = canonicalCapacityKey(norm);
          if (seen.has(key)) {
            // Delete duplicate
            await sequelize.query(
              `DELETE FROM equipment_options WHERE id = :id`,
              { replacements: { id: row.id } },
            );
          } else {
            seen.add(key);
            if (row.value !== norm) {
              await sequelize.query(
                `UPDATE equipment_options SET value = :norm WHERE id = :id`,
                { replacements: { norm, id: row.id } },
              );
            }
          }
        }

        // Ensure all DEFAULT_TRUCK_CAPACITIES exist
        for (let i = 0; i < DEFAULT_TRUCK_CAPACITIES.length; i++) {
          const defCap = DEFAULT_TRUCK_CAPACITIES[i];
          const key = canonicalCapacityKey(defCap);
          if (!seen.has(key)) {
            seen.add(key);
            await sequelize.query(
              `INSERT INTO equipment_options (category, value, display_order, is_active, created_at, updated_at)
               VALUES ('TRUCK_CAPACITY', :defCap, :order, true, NOW(), NOW())`,
              { replacements: { defCap, order: i + 1 } },
            );
          }
        }
      }
    } catch (err) {
      console.warn(
        '[phase-90] Notice during equipment_options migration:',
        err?.message || err,
      );
    }

    // 2. Normalize truck_capacity in freight_quotes
    try {
      const [quotes]: any = await sequelize.query(`
        SELECT id, truck_capacity
        FROM freight_quotes
        WHERE truck_capacity IS NOT NULL AND TRIM(truck_capacity) != ''
      `);

      if (Array.isArray(quotes) && quotes.length > 0) {
        for (const q of quotes) {
          const norm = normalizeTruckCapacity(q.truck_capacity);
          if (q.truck_capacity !== norm) {
            await sequelize.query(
              `UPDATE freight_quotes SET truck_capacity = :norm WHERE id = :id`,
              { replacements: { norm, id: q.id } },
            );
          }
        }
      }
    } catch (err) {
      console.warn(
        '[phase-90] Notice during freight_quotes migration:',
        err?.message || err,
      );
    }
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    // Irreversible normalization
  }
  return { up, down };
})();

const _phase_91 = (() => {
  const phase = '91';
  const name = 'add-charge-date-to-freight-quote-charges';

  async function up(queryInterface: QueryInterface): Promise<void> {
    const sequelize = queryInterface.sequelize;
    await sequelize.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'freight_quote_charges' AND column_name = 'charge_date'
        ) THEN
          ALTER TABLE freight_quote_charges ADD COLUMN charge_date DATE;
        END IF;
      END $$;
    `);
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    const sequelize = queryInterface.sequelize;
    await sequelize.query(`
      ALTER TABLE freight_quote_charges DROP COLUMN IF EXISTS charge_date;
    `);
  }
  return { up, down };
})();

const _phase_92 = (() => {
  const phase = '92';
  const name = 'add-payment-term-id-to-freight-quotes';

  async function up(queryInterface: QueryInterface): Promise<void> {
    const sequelize = queryInterface.sequelize;
    await sequelize.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'freight_quotes' AND column_name = 'payment_term_id'
        ) THEN
          ALTER TABLE freight_quotes 
          ADD COLUMN payment_term_id INTEGER REFERENCES payment_terms(id) ON DELETE SET NULL;
        END IF;
      END $$;

      CREATE INDEX IF NOT EXISTS idx_freight_quotes_payment_term_id 
      ON freight_quotes(payment_term_id);

      -- Backfill payment_term_id from existing payment_terms string if matching
      UPDATE freight_quotes fq
      SET payment_term_id = pt.id
      FROM payment_terms pt
      WHERE fq.payment_term_id IS NULL 
        AND fq.payment_terms IS NOT NULL 
        AND LOWER(TRIM(fq.payment_terms)) = LOWER(TRIM(pt.name));
    `);
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    const sequelize = queryInterface.sequelize;
    await sequelize.query(`
      DROP INDEX IF EXISTS idx_freight_quotes_payment_term_id;
      ALTER TABLE freight_quotes DROP COLUMN IF EXISTS payment_term_id;
    `);
  }
  return { up, down };
})();

export async function up(queryInterface: QueryInterface): Promise<void> {
  await _phase_37.up(queryInterface);
  await _phase_38.up(queryInterface);
  await _phase_41.up(queryInterface);
  await _phase_44.up(queryInterface);
  await _phase_45.up(queryInterface);
  await _phase_52.up(queryInterface);
  await _phase_61.up(queryInterface);
  await _phase_83.up(queryInterface);
  await _phase_85.up(queryInterface);
  await _phase_86.up(queryInterface);
  await _phase_89.up(queryInterface);
  await _phase_90.up(queryInterface);
  await _phase_91.up(queryInterface);
  await _phase_92.up(queryInterface);
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  let hasError = false;
  let firstError: any;
  try {
    await (_phase_92.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_91.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_90.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_89.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_86.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_85.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_83.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_61.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_52.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_45.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_44.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_41.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_38.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_37.down as (queryInterface: QueryInterface) => Promise<void>)(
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
