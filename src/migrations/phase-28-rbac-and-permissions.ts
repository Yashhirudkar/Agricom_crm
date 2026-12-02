import { QueryInterface, DataTypes, QueryTypes } from 'sequelize';

export const phase = '28';
export const name = 'RBAC and permissions (consolidated)';

const _phase_78 = (() => {
  const phase = '78';
  const name = 'add indexes for permission bootstrap lookups';

  const INDEXES = [
    ['app_modules', 'idx_app_modules_name', 'name'],
    ['module_resources', 'idx_module_resources_name', 'name'],
    ['module_resources', 'idx_module_resources_module_id', 'module_id'],
    [
      'resource_actions',
      'idx_resource_actions_resource_id_name',
      'resource_id, name',
    ],
    [
      'client_module_access',
      'idx_client_module_access_module_client',
      'module_id, client_id',
    ],
    [
      'client_action_access',
      'idx_client_action_access_action_client',
      'resource_action_id, client_id',
    ],
    [
      'role_action_permissions',
      'idx_role_action_permissions_role_action',
      'role_id, resource_action_id',
    ],
  ] as const;

  async function up(queryInterface: QueryInterface): Promise<void> {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      for (const [table, index, fields] of INDEXES) {
        await queryInterface.sequelize.query(
          `CREATE INDEX IF NOT EXISTS ${index} ON ${table} (${fields})`,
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
      for (const [table, index] of INDEXES) {
        await queryInterface.sequelize.query(`DROP INDEX IF EXISTS ${index}`, {
          transaction,
        });
      }
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }
  return { up, down };
})();

const _phase_79 = (() => {
  const phase = '79';
  const name =
    'create documents module and shipment stuffing execution rbac and sidebar';

  async function up(queryInterface: QueryInterface): Promise<void> {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const seq = queryInterface.sequelize;

      // 1. Ensure AppModule "Documents"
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
        // 2. Ensure ModuleResource "shipment_stuffing_execution"
        await seq.query(
          `UPDATE module_resources
           SET module_id = :docModuleId, display_name = 'Shipment Stuffing Execution'
           WHERE name = 'shipment_stuffing_execution';`,
          { replacements: { docModuleId }, transaction },
        );

        await seq.query(
          `INSERT INTO module_resources (name, display_name, module_id, sort_order, "createdAt", "updatedAt")
           SELECT 'shipment_stuffing_execution', 'Shipment Stuffing Execution', :docModuleId, 10, NOW(), NOW()
           WHERE NOT EXISTS (
             SELECT 1 FROM module_resources WHERE name = 'shipment_stuffing_execution'
           );`,
          { replacements: { docModuleId }, transaction },
        );

        const [stuffingResource]: any[] = await seq.query(
          `SELECT id FROM module_resources WHERE name = 'shipment_stuffing_execution' LIMIT 1;`,
          { type: 'SELECT', transaction },
        );
        const stuffingResourceId = stuffingResource?.id;

        if (stuffingResourceId) {
          // 3. Ensure ResourceActions VIEW and UPDATE
          await seq.query(
            `INSERT INTO resource_actions (name, display_name, resource_id, sort_order, "createdAt", "updatedAt")
             SELECT 'VIEW', 'VIEW', :stuffingResourceId, 0, NOW(), NOW()
             WHERE NOT EXISTS (
               SELECT 1 FROM resource_actions
               WHERE name = 'VIEW' AND resource_id = :stuffingResourceId
             );`,
            { replacements: { stuffingResourceId }, transaction },
          );

          await seq.query(
            `INSERT INTO resource_actions (name, display_name, resource_id, sort_order, "createdAt", "updatedAt")
             SELECT 'UPDATE', 'UPDATE', :stuffingResourceId, 10, NOW(), NOW()
             WHERE NOT EXISTS (
               SELECT 1 FROM resource_actions
               WHERE name = 'UPDATE' AND resource_id = :stuffingResourceId
             );`,
            { replacements: { stuffingResourceId }, transaction },
          );

          const actions: any[] = await seq.query(
            `SELECT id FROM resource_actions WHERE resource_id = :stuffingResourceId;`,
            {
              replacements: { stuffingResourceId },
              type: 'SELECT',
              transaction,
            },
          );

          // 4. Grant to Admin & Client Admin roles
          const roles: any[] = await seq.query(
            `SELECT id FROM roles WHERE name IN ('Admin', 'Client Admin');`,
            { type: 'SELECT', transaction },
          );

          for (const role of roles) {
            for (const action of actions) {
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

          // 5. Grant client access for existing clients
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

            for (const action of actions) {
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

      // 6. Ensure SidebarFolder "Documents"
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
      } else {
        await seq.query(
          `UPDATE sidebar_folders SET is_active = true, is_collapsible = true, sort_order = 85 WHERE id = :folderId;`,
          { replacements: { folderId }, transaction },
        );
      }

      if (folderId) {
        // 7. Ensure SidebarItem "Shipment Stuffing Execution"
        const [existingItem]: any[] = await seq.query(
          `SELECT id FROM sidebar_items WHERE route = '/documents/shipment-stuffing-execution' LIMIT 1;`,
          { type: 'SELECT', transaction },
        );

        let itemId = existingItem?.id;
        if (!itemId) {
          await seq.query(
            `INSERT INTO sidebar_items (name, route, icon_name, folder_id, sort_order, is_active, permission_link, "createdAt", "updatedAt")
             VALUES ('Shipment Stuffing Execution', '/documents/shipment-stuffing-execution', 'FileText', :folderId, 10, true, 'shipment_stuffing_execution:view', NOW(), NOW());`,
            { replacements: { folderId }, transaction },
          );
          const [newItem]: any[] = await seq.query(
            `SELECT id FROM sidebar_items WHERE route = '/documents/shipment-stuffing-execution' LIMIT 1;`,
            { type: 'SELECT', transaction },
          );
          itemId = newItem?.id;
        } else {
          await seq.query(
            `UPDATE sidebar_items SET name = 'Shipment Stuffing Execution', folder_id = :folderId, icon_name = 'FileText', permission_link = 'shipment_stuffing_execution:view', is_active = true WHERE id = :itemId;`,
            { replacements: { folderId, itemId }, transaction },
          );
        }

        // 8. Grant client access to sidebar folder & item
        const clients: any[] = await seq.query(`SELECT id FROM clients;`, {
          type: 'SELECT',
          transaction,
        });

        for (const client of clients) {
          await seq.query(
            `INSERT INTO client_folder_access (client_id, folder_id, created_at)
             SELECT :clientId, :folderId, NOW()
             WHERE NOT EXISTS (
               SELECT 1 FROM client_folder_access
               WHERE client_id = :clientId AND folder_id = :folderId
             );`,
            { replacements: { clientId: client.id, folderId }, transaction },
          );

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

  async function down(queryInterface: QueryInterface): Promise<void> {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const seq = queryInterface.sequelize;
      await seq.query(
        `DELETE FROM sidebar_items WHERE route = '/documents/shipment-stuffing-execution';`,
        { transaction },
      );
      await seq.query(`DELETE FROM sidebar_folders WHERE name = 'Documents';`, {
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

const _phase_82 = (() => {
  const phase = '82';
  const name = 'create permission groups tables and seed functional groups';

  async function up(queryInterface: QueryInterface): Promise<void> {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const seq = queryInterface.sequelize;

      // 1. Create permission_groups table
      await seq.query(
        `CREATE TABLE IF NOT EXISTS permission_groups (
          id SERIAL PRIMARY KEY,
          name VARCHAR(100) NOT NULL UNIQUE,
          slug VARCHAR(100) NOT NULL UNIQUE,
          description TEXT,
          icon VARCHAR(50),
          color VARCHAR(50),
          sort_order INTEGER DEFAULT 0,
          "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          "updatedAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );`,
        { transaction },
      );

      // 2. Create permission_group_modules join table
      await seq.query(
        `CREATE TABLE IF NOT EXISTS permission_group_modules (
          id SERIAL PRIMARY KEY,
          group_id INTEGER NOT NULL REFERENCES permission_groups(id) ON DELETE CASCADE,
          module_id INTEGER NOT NULL REFERENCES app_modules(id) ON DELETE CASCADE,
          sort_order INTEGER DEFAULT 0,
          "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          "updatedAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          CONSTRAINT uq_group_module UNIQUE (group_id, module_id)
        );`,
        { transaction },
      );

      // 3. Create role_permission_groups join table
      await seq.query(
        `CREATE TABLE IF NOT EXISTS role_permission_groups (
          id SERIAL PRIMARY KEY,
          role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
          group_id INTEGER NOT NULL REFERENCES permission_groups(id) ON DELETE CASCADE,
          "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          "updatedAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          CONSTRAINT uq_role_group UNIQUE (role_id, group_id)
        );`,
        { transaction },
      );

      // 4. Seed standard Enterprise Permission Groups
      const groups = [
        {
          name: 'Administration',
          slug: 'administration',
          description:
            'System administration, company setup, user management, and security roles',
          icon: 'Shield',
          color: 'purple',
          sort_order: 1,
          modules: ['Roles', 'Users', 'Companies', 'Clients', 'System'],
        },
        {
          name: 'Leave Management',
          slug: 'leave_management',
          description:
            'Employee leaves, leave applications, approvals, and leave types',
          icon: 'CalendarCheck',
          color: 'emerald',
          sort_order: 2,
          modules: ['Leaves', 'Leave Types'],
        },
        {
          name: 'Attendance',
          slug: 'attendance',
          description:
            'Time tracking, biometric devices, shifts, corrections, and reports',
          icon: 'Clock',
          color: 'amber',
          sort_order: 3,
          modules: ['Attendance'],
        },
        {
          name: 'HR Management',
          slug: 'hr_management',
          description:
            'Employees, departments, designations, branches, and HR policies',
          icon: 'Users',
          color: 'blue',
          sort_order: 4,
          modules: [
            'Employees',
            'Departments',
            'Designations',
            'Branches',
            'HR Policy',
          ],
        },
        {
          name: 'Sales',
          slug: 'sales',
          description:
            'Sales contracts, shipments, purchase contracts, cargo availability, and stock',
          icon: 'FileCheck',
          color: 'indigo',
          sort_order: 5,
          modules: [
            'Sales Contract',
            'Shipments',
            'Purchase-contracts',
            'Cargo Availability',
            'Stock Management',
            'Quotation',
          ],
        },
        {
          name: 'Enquiries & Orders',
          slug: 'enquiries_orders',
          description:
            'Customer enquiries, sales follow-ups, and confirmed orders',
          icon: 'MessageSquare',
          color: 'cyan',
          sort_order: 6,
          modules: ['Enquiry', 'Follow Up', 'Confirmed Orders'],
        },
        {
          name: 'Logistics',
          slug: 'logistics',
          description:
            'Transport management, freight negotiations, and monthly stock summary',
          icon: 'Truck',
          color: 'orange',
          sort_order: 7,
          modules: ['Logistics'],
        },
        {
          name: 'Masters',
          slug: 'masters',
          description:
            'Global products, categories, packaging specs, shipping lines, ports, and terms',
          icon: 'Database',
          color: 'teal',
          sort_order: 8,
          modules: [
            'Category',
            'Product',
            'Country',
            'Hscode',
            'Partnerrole',
            'Partner',
            'Partner Dynamic Schema',
            'Bagspec',
            'Shipment-type',
            'Payment-term',
            'Trade-document',
            'Exchange Rates',
            'Financial Year',
            'Port Master',
            'Shipping Lines',
            'Notification',
          ],
        },
        {
          name: 'Reports',
          slug: 'reports',
          description:
            'Executive sales analytics, performance summaries, and export tools',
          icon: 'BarChart3',
          color: 'rose',
          sort_order: 9,
          modules: ['Sales Report'],
        },
        {
          name: 'Documents',
          slug: 'documents',
          description:
            'Stuffing execution records, commercial invoices, and file attachments',
          icon: 'FileText',
          color: 'slate',
          sort_order: 10,
          modules: ['Documents', 'Attachments'],
        },
        {
          name: 'Collaboration & Tasks',
          slug: 'collaboration_tasks',
          description:
            'Internal team chat, tasks, and company holidays calendar',
          icon: 'Briefcase',
          color: 'violet',
          sort_order: 11,
          modules: ['Chat', 'Task', 'Holidays'],
        },
      ];

      for (const grp of groups) {
        await seq.query(
          `INSERT INTO permission_groups (name, slug, description, icon, color, sort_order, "createdAt", "updatedAt")
           VALUES (:name, :slug, :description, :icon, :color, :sort_order, NOW(), NOW())
           ON CONFLICT (slug) DO UPDATE
           SET name = EXCLUDED.name,
               description = EXCLUDED.description,
               icon = EXCLUDED.icon,
               color = EXCLUDED.color,
               sort_order = EXCLUDED.sort_order,
               "updatedAt" = NOW();`,
          {
            replacements: {
              name: grp.name,
              slug: grp.slug,
              description: grp.description,
              icon: grp.icon,
              color: grp.color,
              sort_order: grp.sort_order,
            },
            transaction,
          },
        );

        const [groupRecord]: any[] = await seq.query(
          `SELECT id FROM permission_groups WHERE slug = :slug LIMIT 1;`,
          { replacements: { slug: grp.slug }, type: 'SELECT', transaction },
        );

        if (groupRecord?.id) {
          for (let mIdx = 0; mIdx < grp.modules.length; mIdx++) {
            const modName = grp.modules[mIdx];
            const [appMod]: any[] = await seq.query(
              `SELECT id FROM app_modules WHERE LOWER(name) = LOWER(:modName) LIMIT 1;`,
              { replacements: { modName }, type: 'SELECT', transaction },
            );

            if (appMod?.id) {
              await seq.query(
                `INSERT INTO permission_group_modules (group_id, module_id, sort_order, "createdAt", "updatedAt")
                 VALUES (:groupId, :moduleId, :sortOrder, NOW(), NOW())
                 ON CONFLICT (group_id, module_id) DO UPDATE
                 SET sort_order = EXCLUDED.sort_order,
                     "updatedAt" = NOW();`,
                {
                  replacements: {
                    groupId: groupRecord.id,
                    moduleId: appMod.id,
                    sortOrder: mIdx * 10,
                  },
                  transaction,
                },
              );
            }
          }
        }
      }

      await transaction.commit();
    } catch (err) {
      await transaction.rollback();
      throw err;
    }
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.sequelize.query(
        'DROP TABLE IF EXISTS role_permission_groups CASCADE;',
        { transaction },
      );
      await queryInterface.sequelize.query(
        'DROP TABLE IF EXISTS permission_group_modules CASCADE;',
        { transaction },
      );
      await queryInterface.sequelize.query(
        'DROP TABLE IF EXISTS permission_groups CASCADE;',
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

export async function up(queryInterface: QueryInterface): Promise<void> {
  await _phase_78.up(queryInterface);
  await _phase_79.up(queryInterface);
  await _phase_82.up(queryInterface);
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  let hasError = false;
  let firstError: any;
  try {
    await (_phase_82.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_79.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_78.down as (queryInterface: QueryInterface) => Promise<void>)(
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
