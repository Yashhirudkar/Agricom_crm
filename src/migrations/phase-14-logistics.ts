import { QueryInterface, DataTypes, QueryTypes } from 'sequelize';
import { DEFAULT_EQUIPMENT_SEED } from '../masters/equipment-option/equipment-option.service';

export const phase = '14';
export const name = 'Freight and logistics (consolidated)';

const _migration_0 = (() => {
  const phase = '15';
  const name = 'Enterprise Logistics & Freight Management Module Architecture';

  async function up(queryInterface: QueryInterface): Promise<void> {
    const sequelize = queryInterface.sequelize;

    // 1. Create Sequences for LOG/YYYY/###### and FQ/YYYY/######
    await sequelize
      .query(`CREATE SEQUENCE IF NOT EXISTS logistics_no_seq START 1;`)
      .catch(() => {});
    await sequelize
      .query(`CREATE SEQUENCE IF NOT EXISTS freight_quotes_no_seq START 1;`)
      .catch(() => {});

    // 2. Create logistics Table
    await queryInterface.createTable(
      'logistics',
      {
        id: {
          type: DataTypes.INTEGER,
          primaryKey: true,
          autoIncrement: true,
          allowNull: false,
        },
        logistics_number: {
          type: DataTypes.STRING(50),
          allowNull: false,
          unique: true,
        },
        enquiry_id: {
          type: DataTypes.UUID,
          allowNull: false,
          references: { model: 'enquiries', key: 'id' },
          onDelete: 'CASCADE',
        },
        purchase_contract_id: {
          type: DataTypes.INTEGER,
          allowNull: true,
          references: { model: 'purchase_contracts', key: 'id' },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        mode: {
          type: DataTypes.STRING(50),
          allowNull: false,
          defaultValue: 'Domestic',
        },
        transport_mode: {
          type: DataTypes.STRING(50),
          allowNull: false,
          defaultValue: 'Road',
        },
        status: {
          type: DataTypes.STRING(50),
          allowNull: false,
          defaultValue: 'Pending',
        },
        selected_freight_id: { type: DataTypes.INTEGER, allowNull: true },
        estimated_dispatch_date: { type: DataTypes.DATEONLY, allowNull: true },
        estimated_arrival_date: { type: DataTypes.DATEONLY, allowNull: true },
        actual_dispatch_date: { type: DataTypes.DATEONLY, allowNull: true },
        actual_arrival_date: { type: DataTypes.DATEONLY, allowNull: true },
        remarks: { type: DataTypes.TEXT, allowNull: true },
        created_by: {
          type: DataTypes.INTEGER,
          allowNull: true,
          references: { model: 'users', key: 'id' },
          onDelete: 'SET NULL',
        },
        updated_by: {
          type: DataTypes.INTEGER,
          allowNull: true,
          references: { model: 'users', key: 'id' },
          onDelete: 'SET NULL',
        },
        created_at: { type: DataTypes.DATE, allowNull: false },
        updated_at: { type: DataTypes.DATE, allowNull: false },
        deleted_at: { type: DataTypes.DATE, allowNull: true },
      },
      { ifNotExists: true } as any,
    );

    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_logistics_enquiry_id ON logistics (enquiry_id);
    `);
    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_logistics_status ON logistics (status);
    `);

    // 3. Create freight_quotes Table
    await queryInterface.createTable(
      'freight_quotes',
      {
        id: {
          type: DataTypes.INTEGER,
          primaryKey: true,
          autoIncrement: true,
          allowNull: false,
        },
        quote_number: {
          type: DataTypes.STRING(50),
          allowNull: false,
          unique: true,
        },
        logistics_id: {
          type: DataTypes.INTEGER,
          allowNull: false,
          references: { model: 'logistics', key: 'id' },
          onDelete: 'CASCADE',
        },
        quote_date: { type: DataTypes.DATEONLY, allowNull: false },
        seller_id: {
          type: DataTypes.INTEGER,
          allowNull: false,
          references: { model: 'partners', key: 'id' },
          onDelete: 'RESTRICT',
        },
        carrier_reference_no: { type: DataTypes.STRING(100), allowNull: true },
        vehicle_type: { type: DataTypes.STRING(50), allowNull: true },
        container_type: { type: DataTypes.STRING(50), allowNull: true },
        truck_type: { type: DataTypes.STRING(50), allowNull: true },
        truck_capacity: { type: DataTypes.STRING(50), allowNull: true },
        wagon_type: { type: DataTypes.STRING(50), allowNull: true },
        wagon_capacity: { type: DataTypes.STRING(50), allowNull: true },
        shipping_line: { type: DataTypes.STRING(150), allowNull: true },
        contact_person: { type: DataTypes.STRING(100), allowNull: true },
        contact_number: { type: DataTypes.STRING(50), allowNull: true },
        freight_amount: { type: DataTypes.DECIMAL(15, 4), allowNull: false },
        currency: {
          type: DataTypes.STRING(10),
          allowNull: false,
          defaultValue: 'INR',
        },
        fuel_charges: {
          type: DataTypes.DECIMAL(15, 4),
          allowNull: true,
          defaultValue: 0,
        },
        additional_charges: {
          type: DataTypes.DECIMAL(15, 4),
          allowNull: true,
          defaultValue: 0,
        },
        transit_days: {
          type: DataTypes.INTEGER,
          allowNull: false,
          defaultValue: 0,
        },
        validity_date: { type: DataTypes.DATEONLY, allowNull: false },
        payment_terms: { type: DataTypes.STRING(255), allowNull: true },
        remarks: { type: DataTypes.TEXT, allowNull: true },
        is_preferred: {
          type: DataTypes.BOOLEAN,
          allowNull: false,
          defaultValue: false,
        },
        is_rejected: {
          type: DataTypes.BOOLEAN,
          allowNull: false,
          defaultValue: false,
        },
        version: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
        pol: { type: DataTypes.STRING(100), allowNull: true },
        pod: { type: DataTypes.STRING(100), allowNull: true },
        etd: { type: DataTypes.DATE, allowNull: true },
        eta: { type: DataTypes.DATE, allowNull: true },
        free_days: { type: DataTypes.INTEGER, allowNull: true },
        cutoff_date: { type: DataTypes.DATE, allowNull: true },
        vessel: { type: DataTypes.STRING(100), allowNull: true },
        voyage: { type: DataTypes.STRING(50), allowNull: true },
        container_size: { type: DataTypes.STRING(50), allowNull: true },
        created_by: {
          type: DataTypes.INTEGER,
          allowNull: true,
          references: { model: 'users', key: 'id' },
          onDelete: 'SET NULL',
        },
        updated_by: {
          type: DataTypes.INTEGER,
          allowNull: true,
          references: { model: 'users', key: 'id' },
          onDelete: 'SET NULL',
        },
        created_at: { type: DataTypes.DATE, allowNull: false },
        updated_at: { type: DataTypes.DATE, allowNull: false },
        deleted_at: { type: DataTypes.DATE, allowNull: true },
      },
      { ifNotExists: true } as any,
    );

    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_freight_quotes_logistics_id ON freight_quotes (logistics_id);
    `);
    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_freight_quotes_is_preferred ON freight_quotes (is_preferred);
    `);

    // 4. Add foreign key to logistics for selected_freight_id
    await sequelize
      .query(
        `
      ALTER TABLE logistics 
      ADD CONSTRAINT fk_logistics_selected_freight_id 
      FOREIGN KEY (selected_freight_id) 
      REFERENCES freight_quotes(id) 
      ON DELETE SET NULL;
    `,
      )
      .catch(() => {});

    // 5. Add columns/relationships to existing tables
    // Add logistics_id (INTEGER) to sales_contract_shipments table
    await sequelize
      .query(
        `
      ALTER TABLE sales_contract_shipments 
      ADD COLUMN IF NOT EXISTS logistics_id INTEGER REFERENCES logistics(id) ON DELETE SET NULL;
    `,
      )
      .catch(() => {});

    // Add entity_type & entity_id to attachments table if missing
    await sequelize
      .query(
        `
      ALTER TABLE attachments 
      ADD COLUMN IF NOT EXISTS entity_type VARCHAR(100),
      ADD COLUMN IF NOT EXISTS entity_id INTEGER;
    `,
      )
      .catch(() => {});

    // 6. RBAC Configuration: App Module
    const [appModuleRes]: any = await sequelize.query(`
      SELECT id FROM app_modules WHERE name = 'Logistics' LIMIT 1;
    `);
    let targetModuleId: number;
    if (appModuleRes.length > 0) {
      targetModuleId = appModuleRes[0].id;
    } else {
      const [insertModuleRes]: any = await sequelize.query(`
        INSERT INTO app_modules (name, sort_order, "createdAt", "updatedAt")
        VALUES ('Logistics', 40, NOW(), NOW())
        RETURNING id;
      `);
      targetModuleId = insertModuleRes[0].id;
    }

    // 7. RBAC Configuration: Module Resource
    const [modResourceRes]: any = await sequelize.query(`
      SELECT id FROM module_resources WHERE name = 'logistics' LIMIT 1;
    `);
    let targetResourceId: number;
    if (modResourceRes.length > 0) {
      targetResourceId = modResourceRes[0].id;
      await sequelize.query(
        `UPDATE module_resources SET display_name = 'Logistics & Freight', module_id = :targetModuleId, "updatedAt" = NOW() WHERE id = :targetResourceId;`,
        { replacements: { targetModuleId, targetResourceId } },
      );
    } else {
      const [insertResourceRes]: any = await sequelize.query(
        `
        INSERT INTO module_resources (name, display_name, sort_order, module_id, "createdAt", "updatedAt")
        VALUES ('logistics', 'Logistics & Freight', 0, :targetModuleId, NOW(), NOW())
        RETURNING id;
      `,
        { replacements: { targetModuleId } },
      );
      targetResourceId = insertResourceRes[0].id;
    }

    // 8. RBAC Configuration: Resource Actions
    const logisticsActions = [
      { name: 'CREATE', sort: 10 },
      { name: 'VIEW', sort: 20 },
      { name: 'UPDATE', sort: 30 },
      { name: 'DELETE', sort: 40 },
    ];

    const actionIds: number[] = [];

    for (const act of logisticsActions) {
      const [checkRes]: any = await sequelize.query(
        `SELECT id FROM resource_actions WHERE resource_id = :targetResourceId AND name = :actionName;`,
        { replacements: { targetResourceId, actionName: act.name } },
      );

      let actionId: number;
      if (checkRes.length > 0) {
        actionId = checkRes[0].id;
        await sequelize.query(
          `UPDATE resource_actions SET sort_order = :sortOrder, "updatedAt" = NOW() WHERE id = :actionId;`,
          { replacements: { sortOrder: act.sort, actionId } },
        );
      } else {
        const [insertRes]: any = await sequelize.query(
          `INSERT INTO resource_actions (name, display_name, sort_order, resource_id, "createdAt", "updatedAt")
           VALUES (:actionName, :actionName, :sortOrder, :targetResourceId, NOW(), NOW())
           RETURNING id;`,
          {
            replacements: {
              actionName: act.name,
              sortOrder: act.sort,
              targetResourceId,
            },
          },
        );
        actionId = insertRes[0].id;
      }
      actionIds.push(actionId);
    }

    // 9. Grant Role Permissions (Roles 1, 2 & 3)
    for (const roleId of [1, 2, 3]) {
      const [roleExists]: any = await sequelize.query(
        `SELECT id FROM roles WHERE id = :roleId;`,
        { replacements: { roleId } },
      );
      if (roleExists.length === 0) continue;

      for (const actionId of actionIds) {
        const [hasPerm]: any = await sequelize.query(
          `SELECT id FROM role_action_permissions WHERE role_id = :roleId AND resource_action_id = :actionId;`,
          { replacements: { roleId, actionId } },
        );
        if (hasPerm.length === 0) {
          await sequelize.query(
            `INSERT INTO role_action_permissions (role_id, resource_action_id, "createdAt", "updatedAt")
             VALUES (:roleId, :actionId, NOW(), NOW());`,
            { replacements: { roleId, actionId } },
          );
        }
      }
    }

    // 10. Grant Client Action Access
    const [clientsRes]: any = await sequelize.query(`SELECT id FROM clients;`);
    const clientIds = clientsRes.map((r: any) => r.id);

    for (const clientId of clientIds) {
      for (const actionId of actionIds) {
        const [hasAccess]: any = await sequelize.query(
          `SELECT id FROM client_action_access WHERE client_id = :clientId AND resource_action_id = :actionId;`,
          { replacements: { clientId, actionId } },
        );
        if (hasAccess.length === 0) {
          await sequelize.query(
            `INSERT INTO client_action_access (client_id, resource_action_id, created_at)
             VALUES (:clientId, :actionId, NOW());`,
            { replacements: { clientId, actionId } },
          );
        }
      }

      const [hasModuleAccess]: any = await sequelize.query(
        `SELECT id FROM client_module_access WHERE client_id = :clientId AND module_id = :targetModuleId;`,
        { replacements: { clientId, targetModuleId } },
      );
      if (hasModuleAccess.length === 0) {
        await sequelize.query(
          `INSERT INTO client_module_access (client_id, module_id, created_at)
           VALUES (:clientId, :targetModuleId, NOW());`,
          { replacements: { clientId, targetModuleId } },
        );
      }
    }

    // 11. Seed Sidebar Folder & Item
    const [logisticsFolder]: any = await sequelize.query(`
      SELECT id FROM sidebar_folders WHERE name = 'Logistics' LIMIT 1;
    `);

    let folderId: number;
    if (logisticsFolder.length > 0) {
      folderId = logisticsFolder[0].id;
    } else {
      const [insertFolderRes]: any = await sequelize.query(`
        INSERT INTO sidebar_folders (name, icon_name, sort_order, is_collapsible, "createdAt", "updatedAt")
        VALUES ('Logistics', 'Truck', 40, true, NOW(), NOW())
        RETURNING id;
      `);
      folderId = insertFolderRes[0].id;
    }

    const [existingItem]: any = await sequelize.query(`
      SELECT id FROM sidebar_items WHERE route = '/logistics/transport-management' LIMIT 1;
    `);

    let itemId: number;
    if (existingItem.length > 0) {
      itemId = existingItem[0].id;
      await sequelize.query(
        `UPDATE sidebar_items
         SET name = 'Transport Management', folder_id = :folderId, sort_order = 10,
             permission_link = 'logistics:view', "updatedAt" = NOW()
         WHERE id = :itemId;`,
        { replacements: { folderId, itemId } },
      );
    } else {
      const [insertItemRes]: any = await sequelize.query(
        `INSERT INTO sidebar_items (name, route, icon_name, folder_id, sort_order, is_active, permission_link, "createdAt", "updatedAt")
         VALUES ('Transport Management', '/logistics/transport-management', 'Truck', :folderId, 10, true, 'logistics:view', NOW(), NOW())
         RETURNING id;`,
        { replacements: { folderId } },
      );
      itemId = insertItemRes[0].id;
    }

    for (const clientId of clientIds) {
      // Grant Folder Access
      const [hasFolderAccess]: any = await sequelize.query(
        `SELECT id FROM client_folder_access WHERE client_id = :clientId AND folder_id = :folderId;`,
        { replacements: { clientId, folderId } },
      );
      if (hasFolderAccess.length === 0) {
        await sequelize.query(
          `INSERT INTO client_folder_access (client_id, folder_id, created_at)
           VALUES (:clientId, :folderId, NOW());`,
          { replacements: { clientId, folderId } },
        );
      }

      // Grant Item Access
      const [hasItemAccess]: any = await sequelize.query(
        `SELECT id FROM client_item_access WHERE client_id = :clientId AND item_id = :itemId;`,
        { replacements: { clientId, itemId } },
      );
      if (hasItemAccess.length === 0) {
        await sequelize.query(
          `INSERT INTO client_item_access (client_id, item_id, created_at)
           VALUES (:clientId, :itemId, NOW());`,
          { replacements: { clientId, itemId } },
        );
      }
    }

    console.log(
      '✅ Phase 14 - Logistics Module created and seeded successfully',
    );
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    const sequelize = queryInterface.sequelize;

    // Cleanup Sidebar Access & Items
    await sequelize
      .query(
        `DELETE FROM client_folder_access WHERE folder_id IN (SELECT id FROM sidebar_folders WHERE name = 'Logistics');`,
      )
      .catch(() => {});
    await sequelize
      .query(
        `DELETE FROM client_item_access WHERE item_id IN (SELECT id FROM sidebar_items WHERE route = '/logistics/transport-management');`,
      )
      .catch(() => {});
    await sequelize
      .query(
        `DELETE FROM sidebar_items WHERE route = '/logistics/transport-management';`,
      )
      .catch(() => {});
    await sequelize
      .query(`DELETE FROM sidebar_folders WHERE name = 'Logistics';`)
      .catch(() => {});

    // Cleanup RBAC Actions & Permissions
    await sequelize
      .query(
        `DELETE FROM client_action_access WHERE resource_action_id IN (SELECT id FROM resource_actions WHERE resource_id IN (SELECT id FROM module_resources WHERE name = 'logistics'));`,
      )
      .catch(() => {});
    await sequelize
      .query(
        `DELETE FROM role_action_permissions WHERE resource_action_id IN (SELECT id FROM resource_actions WHERE resource_id IN (SELECT id FROM module_resources WHERE name = 'logistics'));`,
      )
      .catch(() => {});
    await sequelize
      .query(
        `DELETE FROM resource_actions WHERE resource_id IN (SELECT id FROM module_resources WHERE name = 'logistics');`,
      )
      .catch(() => {});
    await sequelize
      .query(`DELETE FROM module_resources WHERE name = 'logistics';`)
      .catch(() => {});
    await sequelize
      .query(
        `DELETE FROM client_module_access WHERE module_id IN (SELECT id FROM app_modules WHERE name = 'Logistics');`,
      )
      .catch(() => {});
    await sequelize
      .query(`DELETE FROM app_modules WHERE name = 'Logistics';`)
      .catch(() => {});

    // Remove columns from existing tables
    await sequelize
      .query(
        `ALTER TABLE sales_contract_shipments DROP COLUMN IF EXISTS logistics_id;`,
      )
      .catch(() => {});
    // Drop tables
    await sequelize
      .query(
        `ALTER TABLE logistics DROP CONSTRAINT IF EXISTS fk_logistics_selected_freight_id;`,
      )
      .catch(() => {});
    await queryInterface.dropTable('freight_quotes').catch(() => {});
    await queryInterface.dropTable('logistics').catch(() => {});

    // Drop Sequences
    await sequelize
      .query(`DROP SEQUENCE IF EXISTS freight_quotes_no_seq;`)
      .catch(() => {});
    await sequelize
      .query(`DROP SEQUENCE IF EXISTS logistics_no_seq;`)
      .catch(() => {});

    console.log('✅ Phase 14 - Logistics Module reverted');
  }
  return { up, down };
})();

const _migration_1 = (() => {
  const phase = '17';
  const name = 'freight-combined-migrations';

  const DEFAULT_ROAD_CHARGES = [
    { name: 'Basic Freight', code: 'BASIC', isDefault: true },
    { name: 'Loading Charges', code: 'LOADING', isDefault: false },
    { name: 'Unloading Charges', code: 'UNLOADING', isDefault: false },
    { name: 'Toll Charges', code: 'TOLL', isDefault: false },
    { name: 'Documentation Charges', code: 'DOC', isDefault: false },
    { name: 'Fuel Surcharge (FSC)', code: 'FSC', isDefault: false },
    { name: 'Handling Charges', code: 'HANDLING', isDefault: false },
    { name: 'Insurance', code: 'INSURANCE', isDefault: false },
    {
      name: 'Waiting / Detention Charges',
      code: 'DETENTION',
      isDefault: false,
    },
    { name: 'Warehouse Charges', code: 'WAREHOUSE', isDefault: false },
    { name: 'GST', code: 'GST', isDefault: false },
  ];

  const DEFAULT_SEA_CHARGES = [
    { name: 'Ocean Freight', code: 'OFRT', isDefault: true },
    { name: 'THC (Terminal Handling Charges)', code: 'THC', isDefault: false },
    { name: 'Documentation Charges', code: 'DOC', isDefault: false },
    { name: 'ISPS Charges', code: 'ISPS', isDefault: false },
    { name: 'Seal Charges', code: 'SEAL', isDefault: false },
    { name: 'Detention Charges', code: 'DET', isDefault: false },
    { name: 'Demurrage Charges', code: 'DEM', isDefault: false },
  ];

  const DEFAULT_RAIL_CHARGES = [
    { name: 'Basic Freight', code: 'BASIC', isDefault: true },
    { name: 'Loading Charges', code: 'LOADING', isDefault: false },
    { name: 'Unloading Charges', code: 'UNLOADING', isDefault: false },
    { name: 'Handling Charges', code: 'HANDLING', isDefault: false },
    { name: 'Documentation Charges', code: 'DOC', isDefault: false },
    { name: 'Wagon Detention Charges', code: 'DET', isDefault: false },
    { name: 'Insurance', code: 'INSURANCE', isDefault: false },
    { name: 'GST', code: 'GST', isDefault: false },
  ];

  async function up(queryInterface: QueryInterface): Promise<void> {
    // --- From 18 ---
    await queryInterface
      .createTable(
        'equipment_options',
        {
          id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
          },
          category: {
            type: DataTypes.STRING(50),
            allowNull: false,
          },
          value: {
            type: DataTypes.STRING(100),
            allowNull: false,
          },
          display_order: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0,
          },
          is_active: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: true,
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
        },
        { ifNotExists: true } as any,
      )
      .catch(() => {});

    await queryInterface
      .addIndex('equipment_options', ['category'])
      .catch(() => {});
    await queryInterface
      .addIndex('equipment_options', ['is_active'])
      .catch(() => {});

    const rows: any[] = [];
    const now = new Date();
    for (const [category, values] of Object.entries(DEFAULT_EQUIPMENT_SEED)) {
      values.forEach((value, idx) => {
        rows.push({
          category,
          value,
          display_order: idx + 1,
          is_active: true,
          created_at: now,
          updated_at: now,
        });
      });
    }

    if (rows.length > 0) {
      await queryInterface
        .bulkInsert('equipment_options', rows)
        .catch(() => {});
    }

    // --- From 22 ---
    await queryInterface
      .createTable(
        'freight_charge_master',
        {
          id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
          },
          mode: {
            type: DataTypes.STRING(50),
            allowNull: false,
          },
          charge_name: {
            type: DataTypes.STRING(150),
            allowNull: false,
          },
          charge_code: {
            type: DataTypes.STRING(50),
            allowNull: false,
          },
          display_order: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0,
          },
          is_default: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false,
          },
          is_active: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: true,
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
        },
        { ifNotExists: true } as any,
      )
      .catch(() => {});

    await queryInterface
      .addIndex('freight_charge_master', ['mode'], {
        name: 'idx_freight_charge_master_mode',
      })
      .catch(() => {});

    await queryInterface
      .addIndex('freight_charge_master', ['mode', 'charge_name'], {
        name: 'idx_freight_charge_master_mode_name',
        unique: true,
      })
      .catch(() => {});

    await queryInterface
      .createTable(
        'freight_quote_charges',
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
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE',
          },
          charge_master_id: {
            type: DataTypes.INTEGER,
            allowNull: true,
            references: {
              model: 'freight_charge_master',
              key: 'id',
            },
            onDelete: 'SET NULL',
            onUpdate: 'CASCADE',
          },
          charge_name: {
            type: DataTypes.STRING(150),
            allowNull: false,
          },
          amount: {
            type: DataTypes.DECIMAL(15, 4),
            allowNull: false,
          },
          remarks: {
            type: DataTypes.TEXT,
            allowNull: true,
          },
          display_order: {
            type: DataTypes.INTEGER,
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
        },
        { ifNotExists: true } as any,
      )
      .catch(() => {});

    await queryInterface
      .addIndex('freight_quote_charges', ['quote_id'], {
        name: 'idx_freight_quote_charges_quote_id',
      })
      .catch(() => {});

    const freightRows: any[] = [];
    const seedMode = (
      mode: string,
      charges: { name: string; code: string; isDefault: boolean }[],
    ) => {
      charges.forEach((item, idx) => {
        freightRows.push({
          mode,
          charge_name: item.name,
          charge_code: item.code,
          display_order: idx + 1,
          is_default: item.isDefault,
          is_active: true,
          created_at: now,
          updated_at: now,
        });
      });
    };

    seedMode('Road', DEFAULT_ROAD_CHARGES);
    seedMode('Sea', DEFAULT_SEA_CHARGES);
    seedMode('Rail', DEFAULT_RAIL_CHARGES);

    if (freightRows.length > 0) {
      await queryInterface
        .bulkInsert('freight_charge_master', freightRows)
        .catch(() => {});
    }

    // --- From 23 ---
    const sequelize = queryInterface.sequelize;
    const [logisticsFolder]: any = await sequelize
      .query(
        `
      SELECT id FROM sidebar_folders WHERE name = 'Logistics' LIMIT 1;
    `,
      )
      .catch(() => [[]]);

    if (logisticsFolder && logisticsFolder.length > 0) {
      const folderId = logisticsFolder[0].id;
      const [existingItem]: any = await sequelize
        .query(
          `
        SELECT id FROM sidebar_items WHERE route = '/logistics/freight-management' LIMIT 1;
      `,
        )
        .catch(() => [[]]);

      let itemId: number = 0;
      if (existingItem && existingItem.length > 0) {
        itemId = existingItem[0].id;
        await sequelize
          .query(
            `UPDATE sidebar_items
           SET name = 'Freight Management', folder_id = :folderId, sort_order = 20,
               icon_name = 'Package', permission_link = 'logistics:view', "updatedAt" = NOW()
           WHERE id = :itemId;`,
            { replacements: { folderId, itemId } },
          )
          .catch(() => {});
      } else {
        const [insertItemRes]: any = await sequelize
          .query(
            `INSERT INTO sidebar_items (name, route, icon_name, folder_id, sort_order, is_active, permission_link, "createdAt", "updatedAt")
           VALUES ('Freight Management', '/logistics/freight-management', 'Package', :folderId, 20, true, 'logistics:view', NOW(), NOW())
           RETURNING id;`,
            { replacements: { folderId } },
          )
          .catch(() => [[]]);
        if (insertItemRes && insertItemRes.length > 0)
          itemId = insertItemRes[0].id;
      }

      if (itemId) {
        const [clientsRes]: any = await sequelize
          .query(`SELECT id FROM clients;`)
          .catch(() => [[]]);
        const clientIds = clientsRes ? clientsRes.map((r: any) => r.id) : [];

        for (const clientId of clientIds) {
          const [hasItemAccess]: any = await sequelize
            .query(
              `SELECT id FROM client_item_access WHERE client_id = :clientId AND item_id = :itemId;`,
              { replacements: { clientId, itemId } },
            )
            .catch(() => [[]]);

          if (hasItemAccess && hasItemAccess.length === 0) {
            await sequelize
              .query(
                `INSERT INTO client_item_access (client_id, item_id, created_at)
               VALUES (:clientId, :itemId, NOW());`,
                { replacements: { clientId, itemId } },
              )
              .catch(() => {});
          }
        }
      }
    }
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    const sequelize = queryInterface.sequelize;
    // From 23
    await sequelize
      .query(
        `DELETE FROM client_item_access WHERE item_id IN (SELECT id FROM sidebar_items WHERE route = '/logistics/freight-management');`,
      )
      .catch(() => {});
    await sequelize
      .query(
        `DELETE FROM sidebar_items WHERE route = '/logistics/freight-management';`,
      )
      .catch(() => {});

    // From 22
    await queryInterface.dropTable('freight_quote_charges').catch(() => {});
    await queryInterface.dropTable('freight_charge_master').catch(() => {});

    // From 18
    await queryInterface.dropTable('equipment_options').catch(() => {});

    // From 17
    await queryInterface
      .removeColumn('freight_quotes', 'truck_type')
      .catch(() => {});
    await queryInterface
      .removeColumn('freight_quotes', 'truck_capacity')
      .catch(() => {});
    await queryInterface
      .removeColumn('freight_quotes', 'wagon_type')
      .catch(() => {});
    await queryInterface
      .removeColumn('freight_quotes', 'wagon_capacity')
      .catch(() => {});
  }
  return { up, down };
})();

export async function up(queryInterface: QueryInterface): Promise<void> {
  await _migration_0.up(queryInterface);
  await _migration_1.up(queryInterface);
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
