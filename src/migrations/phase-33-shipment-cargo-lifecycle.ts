import { QueryInterface, DataTypes, QueryTypes } from 'sequelize';

export const phase = '33';
export const name = 'Shipment cargo lifecycle (consolidated)';

const _phase_99 = (() => {
  const phase = '99';
  const name = 'preserve confirmed shipment cargo readiness';

  async function up(queryInterface: QueryInterface): Promise<void> {
    await queryInterface.sequelize.query(`
      UPDATE sales_contract_shipments s
      SET cargo_ready_confirmed = TRUE
      WHERE s.cargo_ready_confirmed IS NULL
        AND (EXISTS (
        SELECT 1
        FROM cargo_shipment_allocations csa
        WHERE csa.shipment_id = s.id
          AND csa.status = 'Active'
          AND csa.allocated_qty > 0
      ) OR EXISTS (
        SELECT 1
        FROM cargo_loading cl
        WHERE cl.shipment_id = s.id
          AND cl.status <> 'Cancelled'
          AND cl.loaded_qty > 0
      ));
    `);
  }

  async function down(_queryInterface: QueryInterface): Promise<void> {}
  return { up, down };
})();

const _phase_100 = (() => {
  const phase = '100';
  const name = 'store cargo readiness status and date per shipment';

  async function up(queryInterface: QueryInterface): Promise<void> {
    await queryInterface.sequelize.query(`
      ALTER TABLE sales_contract_shipments
        ADD COLUMN IF NOT EXISTS cargo_ready_status VARCHAR(50);

      WITH matching_readiness AS (
        SELECT
          s.id AS shipment_id,
          cr.status AS readiness_status,
          cr.ready_date,
          ROW_NUMBER() OVER (
            PARTITION BY s.id
            ORDER BY cr.updated_at DESC, cr.id DESC, ca.id DESC
          ) AS row_number
        FROM sales_contract_shipments s
        LEFT JOIN sales_contracts sc ON sc.id = s.sales_contract_id
        JOIN LATERAL (
          SELECT pc.id
          FROM purchase_contracts pc
          LEFT JOIN purchase_contract_shipments pcs
            ON pcs.purchase_contract_id = pc.id
          WHERE (
            pcs.shipment_id = s.id
            OR pc.sales_contract_id = s.sales_contract_id
            OR pc.business_transaction_id = COALESCE(
              s.business_transaction_id,
              sc.business_transaction_id
            )
          )
            AND EXISTS (
              SELECT 1
              FROM cargo_availability ca
              JOIN cargo_readiness cr
                ON cr.cargo_availability_id = ca.id
              WHERE ca.purchase_contract_id = pc.id
                AND cr.status IN ('Ready', 'Approved', 'Not Ready')
            )
          ORDER BY
            CASE
              WHEN pcs.shipment_id = s.id THEN 0
              WHEN pc.sales_contract_id = s.sales_contract_id THEN 1
              ELSE 2
            END,
            pc.updated_at DESC,
            pc.id DESC
          LIMIT 1
        ) pc ON TRUE
        JOIN cargo_availability ca ON ca.purchase_contract_id = pc.id
        JOIN cargo_readiness cr ON cr.cargo_availability_id = ca.id
        WHERE cr.status IN ('Ready', 'Approved', 'Not Ready')
      )
      UPDATE sales_contract_shipments s
      SET
        cargo_ready_confirmed = matching_readiness.readiness_status IN ('Ready', 'Approved'),
        cargo_ready_status = CASE
          WHEN matching_readiness.readiness_status IN ('Ready', 'Approved') THEN 'Ready'
          ELSE 'Not Ready'
        END,
        cargo_ready_date = CASE
          WHEN matching_readiness.readiness_status IN ('Ready', 'Approved')
            THEN matching_readiness.ready_date
          ELSE NULL
        END
      FROM matching_readiness
      WHERE matching_readiness.shipment_id = s.id
        AND matching_readiness.row_number = 1;

      UPDATE sales_contract_shipments
      SET cargo_ready_status = 'Ready'
      WHERE cargo_ready_confirmed = TRUE
        AND cargo_ready_status IS NULL;
    `);
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    await queryInterface.sequelize.query(`
      ALTER TABLE sales_contract_shipments
        DROP COLUMN IF EXISTS cargo_ready_status;
    `);
  }
  return { up, down };
})();

const _phase_101 = (() => {
  const phase = '101';
  const name = 'remove cargo availability and exporter loading operations';

  async function up(queryInterface: QueryInterface): Promise<void> {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `
      UPDATE sales_contract_shipments
      SET cargo_ready_confirmed = CASE
        WHEN cargo_ready_status = 'Ready' THEN TRUE
        WHEN cargo_ready_status = 'Not Ready' THEN FALSE
        ELSE cargo_ready_confirmed
      END
      WHERE cargo_ready_status IN ('Ready', 'Not Ready');

      ALTER TABLE sales_contract_shipments
        DROP COLUMN IF EXISTS cargo_ready_status;

      DELETE FROM client_action_access
      WHERE resource_action_id IN (
        SELECT ra.id
        FROM resource_actions ra
        JOIN module_resources mr ON mr.id = ra.resource_id
        WHERE mr.name IN ('cargo_allocation', 'cargo_availability')
      );

      DELETE FROM role_action_permissions
      WHERE resource_action_id IN (
        SELECT ra.id
        FROM resource_actions ra
        JOIN module_resources mr ON mr.id = ra.resource_id
        WHERE mr.name IN ('cargo_allocation', 'cargo_availability')
      );

      DELETE FROM resource_actions
      WHERE resource_id IN (
        SELECT id
        FROM module_resources
        WHERE name IN ('cargo_allocation', 'cargo_availability')
      );

      DELETE FROM module_resources
      WHERE name IN ('cargo_allocation', 'cargo_availability');

      DELETE FROM client_module_access
      WHERE module_id IN (
        SELECT id FROM app_modules
        WHERE name IN ('Cargo Availability', 'Cargo Allocation')
      );

      DELETE FROM permission_group_modules
      WHERE module_id IN (
        SELECT id FROM app_modules
        WHERE name IN ('Cargo Availability', 'Cargo Allocation')
      );

      DELETE FROM app_modules
      WHERE name IN ('Cargo Availability', 'Cargo Allocation');

      DROP TABLE IF EXISTS cargo_documents;
      DROP TABLE IF EXISTS cargo_loading;
      DROP TABLE IF EXISTS cargo_shipment_allocations;
      DROP TABLE IF EXISTS cargo_readiness;
      DROP TABLE IF EXISTS cargo_availability;
    `,
        { transaction },
      );
    });
  }

  function down(): Promise<void> {
    return Promise.reject(
      new Error(
        'Cargo Availability tables and their data were permanently removed; they cannot be restored by rollback.',
      ),
    );
  }
  return { up, down };
})();

const _phase_102 = (() => {
  const phase = '102';
  const name = 'restore shipment cargo allocation permissions';

  async function up(queryInterface: QueryInterface): Promise<void> {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const sequelize = queryInterface.sequelize;

      await sequelize.query(
        `INSERT INTO app_modules (name, sort_order, "createdAt", "updatedAt")
         SELECT 'Cargo Allocation', 86, NOW(), NOW()
         WHERE NOT EXISTS (
           SELECT 1 FROM app_modules WHERE name = 'Cargo Allocation'
         );`,
        { transaction },
      );

      const [module]: any[] = await sequelize.query(
        `SELECT id FROM app_modules WHERE name = 'Cargo Allocation' LIMIT 1;`,
        { type: 'SELECT', transaction },
      );

      await sequelize.query(
        `INSERT INTO module_resources
           (name, display_name, module_id, sort_order, "createdAt", "updatedAt")
         SELECT 'cargo_allocation', 'Cargo Allocation', :moduleId, 10, NOW(), NOW()
         WHERE NOT EXISTS (
           SELECT 1 FROM module_resources WHERE name = 'cargo_allocation'
         );`,
        { replacements: { moduleId: module.id }, transaction },
      );

      const [resource]: any[] = await sequelize.query(
        `SELECT id FROM module_resources WHERE name = 'cargo_allocation' LIMIT 1;`,
        { type: 'SELECT', transaction },
      );
      const actions = [
        { name: 'VIEW', displayName: 'VIEW', sortOrder: 0 },
        { name: 'CREATE', displayName: 'CREATE', sortOrder: 10 },
        { name: 'UPDATE', displayName: 'UPDATE', sortOrder: 20 },
        {
          name: 'EDIT_COMPLETED',
          displayName: 'EDIT COMPLETED',
          sortOrder: 30,
        },
      ];

      for (const action of actions) {
        await sequelize.query(
          `INSERT INTO resource_actions
             (name, display_name, resource_id, sort_order, "createdAt", "updatedAt")
           SELECT :name, :displayName, :resourceId, :sortOrder, NOW(), NOW()
           WHERE NOT EXISTS (
             SELECT 1 FROM resource_actions
             WHERE name = :name AND resource_id = :resourceId
           );`,
          {
            replacements: {
              ...action,
              resourceId: resource.id,
            },
            transaction,
          },
        );
      }

      const resourceActions: any[] = await sequelize.query(
        `SELECT id
         FROM resource_actions
         WHERE resource_id = :resourceId
           AND name IN ('VIEW', 'CREATE', 'UPDATE', 'EDIT_COMPLETED');`,
        {
          replacements: { resourceId: resource.id },
          type: 'SELECT',
          transaction,
        },
      );
      const clients: any[] = await sequelize.query(`SELECT id FROM clients;`, {
        type: 'SELECT',
        transaction,
      });

      for (const client of clients) {
        await sequelize.query(
          `INSERT INTO client_module_access (client_id, module_id, created_at)
           SELECT :clientId, :moduleId, NOW()
           WHERE NOT EXISTS (
             SELECT 1 FROM client_module_access
             WHERE client_id = :clientId AND module_id = :moduleId
           );`,
          {
            replacements: { clientId: client.id, moduleId: module.id },
            transaction,
          },
        );

        for (const action of resourceActions) {
          await sequelize.query(
            `INSERT INTO client_action_access
               (client_id, resource_action_id, created_at)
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

      const adminRoles: any[] = await sequelize.query(
        `SELECT id FROM roles WHERE name IN ('Admin', 'Client Admin');`,
        { type: 'SELECT', transaction },
      );

      for (const role of adminRoles) {
        for (const action of resourceActions) {
          await sequelize.query(
            `INSERT INTO role_action_permissions
               (role_id, resource_action_id, "createdAt", "updatedAt")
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
    });
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const sequelize = queryInterface.sequelize;

      await sequelize.query(
        `DELETE FROM client_action_access
         WHERE resource_action_id IN (
           SELECT id FROM resource_actions
           WHERE resource_id IN (
             SELECT id FROM module_resources WHERE name = 'cargo_allocation'
           )
         );`,
        { transaction },
      );
      await sequelize.query(
        `DELETE FROM role_action_permissions
         WHERE resource_action_id IN (
           SELECT id FROM resource_actions
           WHERE resource_id IN (
             SELECT id FROM module_resources WHERE name = 'cargo_allocation'
           )
         );`,
        { transaction },
      );
      await sequelize.query(
        `DELETE FROM resource_actions
         WHERE resource_id IN (
           SELECT id FROM module_resources WHERE name = 'cargo_allocation'
         );`,
        { transaction },
      );
      await sequelize.query(
        `DELETE FROM module_resources WHERE name = 'cargo_allocation';`,
        { transaction },
      );
      await sequelize.query(
        `DELETE FROM client_module_access
         WHERE module_id IN (
           SELECT id FROM app_modules WHERE name = 'Cargo Allocation'
         );`,
        { transaction },
      );
      await sequelize.query(
        `DELETE FROM permission_group_modules
         WHERE module_id IN (
           SELECT id FROM app_modules WHERE name = 'Cargo Allocation'
         );`,
        { transaction },
      );
      await sequelize.query(
        `DELETE FROM app_modules WHERE name = 'Cargo Allocation';`,
        { transaction },
      );
    });
  }
  return { up, down };
})();

export async function up(queryInterface: QueryInterface): Promise<void> {
  await _phase_99.up(queryInterface);
  await _phase_100.up(queryInterface);
  await _phase_101.up(queryInterface);
  await _phase_102.up(queryInterface);
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  let hasError = false;
  let firstError: any;
  try {
    await (
      _phase_102.down as (queryInterface: QueryInterface) => Promise<void>
    )(queryInterface);
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (
      _phase_101.down as (queryInterface: QueryInterface) => Promise<void>
    )(queryInterface);
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (
      _phase_100.down as (queryInterface: QueryInterface) => Promise<void>
    )(queryInterface);
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_99.down as (queryInterface: QueryInterface) => Promise<void>)(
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
