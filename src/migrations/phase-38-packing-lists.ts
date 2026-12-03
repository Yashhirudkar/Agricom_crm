import { QueryInterface } from 'sequelize';

export const phase = '38';
export const name = 'Packing lists and stuffing groups';

export async function up(queryInterface: QueryInterface): Promise<void> {
  const transaction = await queryInterface.sequelize.transaction();
  try {
    const seq = queryInterface.sequelize;

    // 1. Create table packing_lists
    await seq.query(
      `CREATE TABLE IF NOT EXISTS packing_lists (
        id SERIAL PRIMARY KEY,
        company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL,
        sales_contract_id INTEGER REFERENCES sales_contracts(id) ON DELETE SET NULL,
        shipment_id INTEGER REFERENCES sales_contract_shipments(id) ON DELETE SET NULL,
        purchase_contract_id INTEGER REFERENCES purchase_contracts(id) ON DELETE SET NULL,
        packing_list_number VARCHAR(100) NOT NULL UNIQUE,
        sequence_number INTEGER NOT NULL DEFAULT 1,
        packing_list_date DATE NOT NULL DEFAULT CURRENT_DATE,
        status VARCHAR(50) NOT NULL DEFAULT 'Draft',
        exporter_ref VARCHAR(100) NOT NULL DEFAULT 'I.E.C. NO.0307027422',
        seller_order_no VARCHAR(100),
        seller_order_date DATE,
        other_ref VARCHAR(255),
        buyer_order_no VARCHAR(100),
        buyer_order_date DATE,
        seller_details JSONB,
        consignee_details JSONB,
        notify_party_details JSONB,
        buyer_other_than_consignee JSONB,
        country_of_origin VARCHAR(150),
        country_of_final_destination VARCHAR(150),
        terms_of_delivery_payment TEXT,
        carriage_by VARCHAR(100) DEFAULT 'ROAD',
        place_of_loading VARCHAR(255),
        place_of_unloading VARCHAR(255),
        final_destination VARCHAR(255),
        truck_numbers JSONB DEFAULT '[]'::jsonb,
        container_numbers JSONB DEFAULT '[]'::jsonb,
        goods_items JSONB DEFAULT '[]'::jsonb,
        currency VARCHAR(10) NOT NULL DEFAULT 'USD',
        total_quantity DECIMAL(14, 3) NOT NULL DEFAULT 0,
        total_net_weight DECIMAL(14, 3) NOT NULL DEFAULT 0,
        total_gross_weight DECIMAL(14, 3) NOT NULL DEFAULT 0,
        total_packages VARCHAR(255),
        declaration TEXT,
        signature_url TEXT,
        stamp_url TEXT,
        signatory_name VARCHAR(255),
        signatory_designation VARCHAR(255),
        remarks TEXT,
        metadata JSONB DEFAULT '{}'::jsonb,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );`,
      { transaction },
    );

    // 2. Indexes for packing_lists
    await seq.query(
      `CREATE INDEX IF NOT EXISTS idx_packing_lists_packing_list_number ON packing_lists(packing_list_number);
       CREATE INDEX IF NOT EXISTS idx_packing_lists_sales_contract_id ON packing_lists(sales_contract_id);
       CREATE INDEX IF NOT EXISTS idx_packing_lists_shipment_id ON packing_lists(shipment_id);
       CREATE INDEX IF NOT EXISTS idx_packing_lists_company_id ON packing_lists(company_id);
       CREATE INDEX IF NOT EXISTS idx_packing_lists_status ON packing_lists(status);
       CREATE INDEX IF NOT EXISTS idx_packing_lists_packing_list_date ON packing_lists(packing_list_date);`,
      { transaction },
    );

    // 3. Create table packing_list_sequences
    await seq.query(
      `CREATE TABLE IF NOT EXISTS packing_list_sequences (
        id SERIAL PRIMARY KEY,
        company_id INTEGER REFERENCES companies(id) ON DELETE CASCADE,
        prefix VARCHAR(50) NOT NULL DEFAULT 'PL',
        current_sequence INTEGER NOT NULL DEFAULT 0,
        padding_length INTEGER NOT NULL DEFAULT 3,
        format_pattern VARCHAR(100) NOT NULL DEFAULT '{PREFIX}-{SEQ}-{CONTRACT}',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_packing_list_company_prefix UNIQUE (company_id, prefix)
      );`,
      { transaction },
    );

    // 4. Create table packing_list_stuffing_groups
    await seq.query(
      `CREATE TABLE IF NOT EXISTS packing_list_stuffing_groups (
        id SERIAL PRIMARY KEY,
        packing_list_id INTEGER NOT NULL UNIQUE REFERENCES packing_lists(id) ON DELETE CASCADE,
        stuffing_group_id INTEGER NULL REFERENCES stuffing_execution_groups(id) ON DELETE SET NULL,
        shipment_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );`,
      { transaction },
    );

    await seq.query(
      `CREATE INDEX IF NOT EXISTS idx_packing_list_stuffing_groups_group_id ON packing_list_stuffing_groups(stuffing_group_id);`,
      { transaction },
    );

    // 5. Ensure AppModule "Documents"
    await seq.query(
      `INSERT INTO app_modules (name, sort_order, "createdAt", "updatedAt")
       SELECT 'Documents', 85, NOW(), NOW()
       WHERE NOT EXISTS (SELECT 1 FROM app_modules WHERE name = 'Documents');`,
      { transaction },
    );

    const [docModule]: any[] = await seq.query(
      `SELECT id FROM app_modules WHERE name = 'Documents' LIMIT 1;`,
      { type: 'SELECT', transaction },
    );
    const docModuleId = docModule?.id;

    if (docModuleId) {
      // 6. Ensure ModuleResource "packing_list"
      await seq.query(
        `INSERT INTO module_resources (name, display_name, module_id, sort_order, "createdAt", "updatedAt")
         SELECT 'packing_list', 'Packing List', :docModuleId, 30, NOW(), NOW()
         WHERE NOT EXISTS (
           SELECT 1 FROM module_resources WHERE name = 'packing_list'
         );`,
        { replacements: { docModuleId }, transaction },
      );

      const [plResource]: any[] = await seq.query(
        `SELECT id FROM module_resources WHERE name = 'packing_list' LIMIT 1;`,
        { type: 'SELECT', transaction },
      );
      const plResourceId = plResource?.id;

      if (plResourceId) {
        const actions = ['VIEW', 'CREATE', 'UPDATE', 'DELETE', 'PRINT', 'DOWNLOAD'];
        for (let i = 0; i < actions.length; i++) {
          const action = actions[i];
          await seq.query(
            `INSERT INTO resource_actions (name, display_name, resource_id, sort_order, "createdAt", "updatedAt")
             SELECT :action, :action, :plResourceId, :order, NOW(), NOW()
             WHERE NOT EXISTS (
               SELECT 1 FROM resource_actions
               WHERE name = :action AND resource_id = :plResourceId
             );`,
            {
              replacements: { action, plResourceId, order: i * 10 },
              transaction,
            },
          );
        }

        const resActions: any[] = await seq.query(
          `SELECT id FROM resource_actions WHERE resource_id = :plResourceId;`,
          {
            replacements: { plResourceId },
            type: 'SELECT',
            transaction,
          },
        );

        const roles: any[] = await seq.query(
          `SELECT id FROM roles WHERE name IN ('Admin', 'Client Admin');`,
          { type: 'SELECT', transaction },
        );

        for (const role of roles) {
          for (const action of resActions) {
            await seq.query(
              `INSERT INTO role_action_permissions (role_id, resource_action_id, "createdAt", "updatedAt")
               SELECT :roleId, :actionId, NOW(), NOW()
               WHERE NOT EXISTS (
                 SELECT 1 FROM role_action_permissions
                 WHERE role_id = :roleId AND resource_action_id = :actionId
               );`,
              {
                replacements: { roleId: role.id, actionId: action.id },
                transaction,
              },
            );
          }
        }

        const clients: any[] = await seq.query(`SELECT id FROM clients;`, {
          type: 'SELECT',
          transaction,
        });

        for (const client of clients) {
          await seq.query(
            `INSERT INTO client_module_access (client_id, module_id, created_at)
             SELECT :clientId, :docModuleId, NOW()
             WHERE NOT EXISTS (
               SELECT 1 FROM client_module_access
               WHERE client_id = :clientId AND module_id = :docModuleId
             );`,
            {
              replacements: { clientId: client.id, docModuleId },
              transaction,
            },
          );

          for (const action of resActions) {
            await seq.query(
              `INSERT INTO client_action_access (client_id, resource_action_id, created_at)
               SELECT :clientId, :actionId, NOW()
               WHERE NOT EXISTS (
                 SELECT 1 FROM client_action_access
                 WHERE client_id = :clientId AND resource_action_id = :actionId
               );`,
              {
                replacements: { clientId: client.id, actionId: action.id },
                transaction,
              },
            );
          }
        }
      }
    }

    // 7. Sidebar Folder "Documents" & Item "Packing List"
    const [existingFolder]: any[] = await seq.query(
      `SELECT id FROM sidebar_folders WHERE name = 'Documents' LIMIT 1;`,
      { type: 'SELECT', transaction },
    );

    let folderId = existingFolder?.id;
    if (!folderId) {
      await seq.query(
        `INSERT INTO sidebar_folders (name, icon_name, sort_order, is_active, is_collapsible, "createdAt", "updatedAt")
         VALUES ('Documents', 'Folder', 85, true, true, NOW(), NOW());`,
        { transaction },
      );
      const [newFolder]: any[] = await seq.query(
        `SELECT id FROM sidebar_folders WHERE name = 'Documents' LIMIT 1;`,
        { type: 'SELECT', transaction },
      );
      folderId = newFolder?.id;
    }

    if (folderId) {
      const [existingItem]: any[] = await seq.query(
        `SELECT id FROM sidebar_items WHERE route = '/documents/packing-lists' LIMIT 1;`,
        { type: 'SELECT', transaction },
      );

      let itemId = existingItem?.id;
      if (!itemId) {
        await seq.query(
          `INSERT INTO sidebar_items (name, route, icon_name, folder_id, sort_order, is_active, permission_link, "createdAt", "updatedAt")
           VALUES ('Packing List', '/documents/packing-lists', 'ClipboardList', :folderId, 30, true, 'packing_list:view', NOW(), NOW());`,
          { replacements: { folderId }, transaction },
        );
        const [newItem]: any[] = await seq.query(
          `SELECT id FROM sidebar_items WHERE route = '/documents/packing-lists' LIMIT 1;`,
          { type: 'SELECT', transaction },
        );
        itemId = newItem?.id;
      } else {
        await seq.query(
          `UPDATE sidebar_items SET name = 'Packing List', folder_id = :folderId, icon_name = 'ClipboardList', permission_link = 'packing_list:view', is_active = true WHERE id = :itemId;`,
          { replacements: { folderId, itemId }, transaction },
        );
      }

      const clients: any[] = await seq.query(`SELECT id FROM clients;`, {
        type: 'SELECT',
        transaction,
      });

      for (const client of clients) {
        if (itemId) {
          await seq.query(
            `INSERT INTO client_item_access (client_id, item_id, created_at)
             SELECT :clientId, :itemId, NOW()
             WHERE NOT EXISTS (
               SELECT 1 FROM client_item_access
               WHERE client_id = :clientId AND item_id = :itemId
             );`,
            { replacements: { clientId: client.id, itemId }, transaction },
          );
        }
      }
    }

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
      `DELETE FROM sidebar_items WHERE route = '/documents/packing-lists';`,
      { transaction },
    );
    await seq.query(
      `DROP TABLE IF EXISTS packing_list_stuffing_groups CASCADE;
       DROP TABLE IF EXISTS packing_lists CASCADE;
       DROP TABLE IF EXISTS packing_list_sequences CASCADE;`,
      { transaction },
    );
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}
