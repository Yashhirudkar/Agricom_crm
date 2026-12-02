import { QueryInterface, DataTypes, QueryTypes } from 'sequelize';

export const phase = '06';
export const name = 'Enquiries (consolidated)';

const _migration_0 = (() => {
  const phase = '09';
  const name =
    'Enquiries, Follow-ups, Notifications & System Activity Architecture';

  async function up(queryInterface: QueryInterface): Promise<void> {
    // ─── 1. holidays ─────────────────────────────────────────────────────────────
    await queryInterface.createTable(
      'holidays',
      {
        id: {
          type: DataTypes.INTEGER,
          primaryKey: true,
          autoIncrement: true,
          allowNull: false,
        },
        clientId: {
          type: DataTypes.INTEGER,
          allowNull: false,
          field: 'clientId',
          references: { model: 'clients', key: 'id' },
          onDelete: 'CASCADE',
        },
        title: { type: DataTypes.STRING(255), allowNull: false },
        holidayDate: {
          type: DataTypes.DATEONLY,
          allowNull: false,
          field: 'holidayDate',
        },
        holidayType: {
          type: DataTypes.STRING(50),
          allowNull: false,
          field: 'holidayType',
        },
        description: { type: DataTypes.TEXT, allowNull: true },
        isOptional: {
          type: DataTypes.BOOLEAN,
          allowNull: false,
          defaultValue: false,
          field: 'isOptional',
        },
        isActive: {
          type: DataTypes.BOOLEAN,
          allowNull: false,
          defaultValue: true,
          field: 'isActive',
        },
        isWeeklyOff: {
          type: DataTypes.BOOLEAN,
          allowNull: false,
          defaultValue: false,
          field: 'isWeeklyOff',
        },
        isHalfDay: {
          type: DataTypes.BOOLEAN,
          allowNull: false,
          defaultValue: false,
          field: 'isHalfDay',
        },
        halfDayStart: {
          type: DataTypes.TIME,
          allowNull: true,
          field: 'halfDayStart',
        },
        halfDayEnd: {
          type: DataTypes.TIME,
          allowNull: true,
          field: 'halfDayEnd',
        },
        createdBy: {
          type: DataTypes.INTEGER,
          allowNull: true,
          field: 'createdBy',
          references: { model: 'users', key: 'id' },
          onDelete: 'SET NULL',
        },
        updatedBy: {
          type: DataTypes.INTEGER,
          allowNull: true,
          field: 'updatedBy',
          references: { model: 'users', key: 'id' },
          onDelete: 'SET NULL',
        },
        createdAt: {
          type: DataTypes.DATE,
          allowNull: false,
          field: 'createdAt',
        },
        updatedAt: {
          type: DataTypes.DATE,
          allowNull: false,
          field: 'updatedAt',
        },
      },
      { ifNotExists: true } as any,
    );
    await queryInterface
      .addIndex('holidays', ['clientId'], { name: 'holidays_client_id' })
      .catch(() => {});

    // ─── 2. holiday_companies ───────────────────────────────────────────────────
    await queryInterface.createTable(
      'holiday_companies',
      {
        id: {
          type: DataTypes.INTEGER,
          primaryKey: true,
          autoIncrement: true,
          allowNull: false,
        },
        holidayId: {
          type: DataTypes.INTEGER,
          allowNull: false,
          field: 'holidayId',
          references: { model: 'holidays', key: 'id' },
          onDelete: 'CASCADE',
        },
        companyId: {
          type: DataTypes.INTEGER,
          allowNull: false,
          field: 'companyId',
          references: { model: 'companies', key: 'id' },
          onDelete: 'CASCADE',
        },
        createdAt: {
          type: DataTypes.DATE,
          allowNull: false,
          field: 'createdAt',
        },
        updatedAt: {
          type: DataTypes.DATE,
          allowNull: false,
          field: 'updatedAt',
        },
      },
      { ifNotExists: true } as any,
    );

    // ─── 3. enquiries (with logistics fields built in) ──────────────────────────
    await queryInterface.createTable(
      'enquiries',
      {
        id: {
          type: DataTypes.UUID,
          primaryKey: true,
          defaultValue: DataTypes.UUIDV4,
          allowNull: false,
        },
        enquiry_no: { type: DataTypes.STRING(50), allowNull: false },
        enquiry_date: { type: DataTypes.DATEONLY, allowNull: false },
        partner_role_id: {
          type: DataTypes.INTEGER,
          allowNull: false,
          references: { model: 'partner_roles', key: 'id' },
          onDelete: 'RESTRICT',
        },
        partner_id: {
          type: DataTypes.INTEGER,
          allowNull: false,
          references: { model: 'partners', key: 'id' },
          onDelete: 'RESTRICT',
        },
        product_id: {
          type: DataTypes.INTEGER,
          allowNull: false,
          references: { model: 'products', key: 'id' },
          onDelete: 'RESTRICT',
        },
        origin_country_id: {
          type: DataTypes.INTEGER,
          allowNull: true,
          references: { model: 'countries', key: 'id' },
          onDelete: 'SET NULL',
        },
        purity: { type: DataTypes.STRING, allowNull: true },
        packing_type_id: {
          type: DataTypes.INTEGER,
          allowNull: true,
          references: { model: 'packing_types', key: 'id' },
          onDelete: 'SET NULL',
        },
        pod_port: { type: DataTypes.STRING, allowNull: true },
        shipment_type: { type: DataTypes.STRING(50), allowNull: true },
        quantity: { type: DataTypes.DECIMAL(15, 4), allowNull: true },
        shipment_date: { type: DataTypes.DATEONLY, allowNull: true },
        buying_interest: { type: DataTypes.DECIMAL(15, 4), allowNull: true },
        potential_enquiry: {
          type: DataTypes.BOOLEAN,
          allowNull: false,
          defaultValue: true,
        },
        status: {
          type: DataTypes.STRING(50),
          allowNull: false,
          defaultValue: 'NEW',
        },
        shipment_mode: { type: DataTypes.STRING(50), allowNull: true },
        origin_port: { type: DataTypes.STRING(100), allowNull: true },
        destination_port: { type: DataTypes.STRING(100), allowNull: true },
        origin_state: { type: DataTypes.STRING(100), allowNull: true },
        origin_city: { type: DataTypes.STRING(100), allowNull: true },
        destination_country: { type: DataTypes.STRING(100), allowNull: true },
        destination_state: { type: DataTypes.STRING(100), allowNull: true },
        destination_city: { type: DataTypes.STRING(100), allowNull: true },
        bid_currency: { type: DataTypes.STRING(10), allowNull: true },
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
        deleted_at: {
          type: DataTypes.DATE,
          allowNull: true,
          field: 'deleted_at',
        },
      },
      { ifNotExists: true } as any,
    );

    await queryInterface
      .addIndex('enquiries', ['enquiry_no'], { name: 'enquiries_enquiry_no' })
      .catch(() => {});
    await queryInterface
      .addIndex('enquiries', ['partner_role_id'], {
        name: 'enquiries_partner_role_id',
      })
      .catch(() => {});
    await queryInterface
      .addIndex('enquiries', ['partner_id'], { name: 'enquiries_partner_id' })
      .catch(() => {});
    await queryInterface
      .addIndex('enquiries', ['product_id'], { name: 'enquiries_product_id' })
      .catch(() => {});
    await queryInterface
      .addIndex('enquiries', ['status'], { name: 'enquiries_status' })
      .catch(() => {});

    // ─── 4. attachments ──────────────────────────────────────────────────────────
    await queryInterface.createTable(
      'attachments',
      {
        id: {
          type: DataTypes.INTEGER,
          primaryKey: true,
          autoIncrement: true,
          allowNull: false,
        },
        entityType: {
          type: DataTypes.STRING(100),
          allowNull: false,
          field: 'entityType',
        },
        entityId: {
          type: DataTypes.INTEGER,
          allowNull: false,
          field: 'entityId',
        },
        fileName: {
          type: DataTypes.STRING(255),
          allowNull: false,
          field: 'fileName',
        },
        filePath: {
          type: DataTypes.STRING(1000),
          allowNull: false,
          field: 'filePath',
        },
        mimeType: {
          type: DataTypes.STRING(100),
          allowNull: true,
          field: 'mimeType',
        },
        fileSize: {
          type: DataTypes.INTEGER,
          allowNull: true,
          field: 'fileSize',
        },
        uploadedBy: {
          type: DataTypes.INTEGER,
          allowNull: true,
          field: 'uploadedBy',
          references: { model: 'users', key: 'id' },
          onDelete: 'SET NULL',
        },
        clientId: {
          type: DataTypes.INTEGER,
          allowNull: true,
          field: 'clientId',
          references: { model: 'clients', key: 'id' },
          onDelete: 'CASCADE',
        },
        createdAt: {
          type: DataTypes.DATE,
          allowNull: false,
          field: 'createdAt',
        },
        updatedAt: {
          type: DataTypes.DATE,
          allowNull: false,
          field: 'updatedAt',
        },
      },
      { ifNotExists: true } as any,
    );

    // ─── 5. audit_logs ───────────────────────────────────────────────────────────
    await queryInterface.createTable(
      'audit_logs',
      {
        id: {
          type: DataTypes.INTEGER,
          primaryKey: true,
          autoIncrement: true,
          allowNull: false,
        },
        clientId: {
          type: DataTypes.INTEGER,
          allowNull: true,
          field: 'clientId',
          references: { model: 'clients', key: 'id' },
          onDelete: 'SET NULL',
        },
        companyId: {
          type: DataTypes.INTEGER,
          allowNull: true,
          field: 'companyId',
          references: { model: 'companies', key: 'id' },
          onDelete: 'SET NULL',
        },
        userId: {
          type: DataTypes.INTEGER,
          allowNull: true,
          field: 'userId',
          references: { model: 'users', key: 'id' },
          onDelete: 'SET NULL',
        },
        entityType: {
          type: DataTypes.STRING(100),
          allowNull: false,
          field: 'entityType',
        },
        entityId: {
          type: DataTypes.INTEGER,
          allowNull: true,
          field: 'entityId',
        },
        action: { type: DataTypes.STRING(100), allowNull: false },
        oldValue: { type: DataTypes.JSONB, allowNull: true, field: 'oldValue' },
        newValue: { type: DataTypes.JSONB, allowNull: true, field: 'newValue' },
        ipAddress: {
          type: DataTypes.STRING(50),
          allowNull: true,
          field: 'ipAddress',
        },
        userAgent: {
          type: DataTypes.STRING(255),
          allowNull: true,
          field: 'userAgent',
        },
        createdAt: {
          type: DataTypes.DATE,
          allowNull: false,
          field: 'createdAt',
        },
        updatedAt: {
          type: DataTypes.DATE,
          allowNull: false,
          field: 'updatedAt',
        },
      },
      { ifNotExists: true } as any,
    );

    await queryInterface
      .addIndex('audit_logs', ['clientId'], { name: 'audit_logs_client_id' })
      .catch(() => {});
    await queryInterface
      .addIndex('audit_logs', ['companyId'], { name: 'audit_logs_company_id' })
      .catch(() => {});
    await queryInterface
      .addIndex('audit_logs', ['userId'], { name: 'audit_logs_user_id' })
      .catch(() => {});

    // ─── 6. profile_activity_logs ────────────────────────────────────────────────
    await queryInterface.createTable(
      'profile_activity_logs',
      {
        id: {
          type: DataTypes.INTEGER,
          primaryKey: true,
          autoIncrement: true,
          allowNull: false,
        },
        userId: {
          type: DataTypes.INTEGER,
          allowNull: true,
          field: 'userId',
          references: { model: 'users', key: 'id' },
          onDelete: 'SET NULL',
        },
        fieldName: {
          type: DataTypes.STRING(100),
          allowNull: false,
          field: 'fieldName',
        },
        oldValue: { type: DataTypes.TEXT, allowNull: true, field: 'oldValue' },
        newValue: { type: DataTypes.TEXT, allowNull: true, field: 'newValue' },
        actorType: {
          type: DataTypes.ENUM('EMPLOYEE', 'ADMIN', 'SYSTEM'),
          allowNull: false,
          defaultValue: 'EMPLOYEE',
          field: 'actorType',
        },
        ipAddress: {
          type: DataTypes.STRING(45),
          allowNull: true,
          field: 'ipAddress',
        },
        userAgent: {
          type: DataTypes.TEXT,
          allowNull: true,
          field: 'userAgent',
        },
        createdAt: {
          type: DataTypes.DATE,
          allowNull: false,
          field: 'createdAt',
        },
        updatedAt: {
          type: DataTypes.DATE,
          allowNull: false,
          field: 'updatedAt',
        },
      },
      { ifNotExists: true } as any,
    );

    await queryInterface
      .addIndex('profile_activity_logs', ['userId'], {
        name: 'profile_activity_logs_user_id',
      })
      .catch(() => {});

    // ─── 7. notifications ────────────────────────────────────────────────────────
    await queryInterface.createTable(
      'notifications',
      {
        id: {
          type: DataTypes.INTEGER,
          primaryKey: true,
          autoIncrement: true,
          allowNull: false,
        },
        userId: {
          type: DataTypes.INTEGER,
          allowNull: false,
          field: 'userId',
          references: { model: 'users', key: 'id' },
          onDelete: 'CASCADE',
        },
        type: { type: DataTypes.STRING(50), allowNull: false },
        referenceType: {
          type: DataTypes.STRING(100),
          allowNull: false,
          field: 'referenceType',
        },
        referenceId: {
          type: DataTypes.INTEGER,
          allowNull: false,
          field: 'referenceId',
        },
        title: { type: DataTypes.STRING(255), allowNull: false },
        payload: { type: DataTypes.JSONB, allowNull: false },
        isRead: {
          type: DataTypes.BOOLEAN,
          allowNull: false,
          defaultValue: false,
          field: 'isRead',
        },
        createdAt: {
          type: DataTypes.DATE,
          allowNull: false,
          field: 'createdAt',
        },
        updatedAt: {
          type: DataTypes.DATE,
          allowNull: false,
          field: 'updatedAt',
        },
      },
      { ifNotExists: true } as any,
    );

    await queryInterface
      .addIndex('notifications', ['userId'], { name: 'notifications_user_id' })
      .catch(() => {});
    await queryInterface
      .addIndex('notifications', ['createdAt'], {
        name: 'notifications_created_at',
      })
      .catch(() => {});

    console.log(
      '✅ Phase 06 - Enquiries, Follow-ups, Notifications & Logs created successfully',
    );

    // --- From phase 16 ---
    await queryInterface
      .addColumn('enquiries', 'origin_zip_code', {
        type: DataTypes.STRING(20),
        allowNull: true,
      })
      .catch(() => {});

    await queryInterface
      .addColumn('enquiries', 'destination_zip_code', {
        type: DataTypes.STRING(20),
        allowNull: true,
      })
      .catch(() => {});

    await queryInterface
      .addColumn('enquiries', 'origin_station_code', {
        type: DataTypes.STRING(20),
        allowNull: true,
      })
      .catch(() => {});

    await queryInterface
      .addColumn('enquiries', 'destination_station_code', {
        type: DataTypes.STRING(20),
        allowNull: true,
      })
      .catch(() => {});
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    await queryInterface.dropTable('notifications').catch(() => {});
    await queryInterface.dropTable('profile_activity_logs').catch(() => {});
    await queryInterface.dropTable('audit_logs').catch(() => {});
    await queryInterface.dropTable('attachments').catch(() => {});
    await queryInterface.dropTable('enquiries').catch(() => {});
    await queryInterface.dropTable('holiday_companies').catch(() => {});
    await queryInterface.dropTable('holidays').catch(() => {});

    // --- From phase 16 ---
    await queryInterface
      .removeColumn('enquiries', 'origin_zip_code')
      .catch(() => {});
    await queryInterface
      .removeColumn('enquiries', 'destination_zip_code')
      .catch(() => {});
    await queryInterface
      .removeColumn('enquiries', 'origin_station_code')
      .catch(() => {});
    await queryInterface
      .removeColumn('enquiries', 'destination_station_code')
      .catch(() => {});

    console.log(
      '✅ Phase 06 - Enquiries, Follow-ups, Notifications & Logs dropped',
    );
  }
  return { up, down };
})();

const _migration_1 = (() => {
  const phase = '46';
  const name = 'Enquiries (consolidated)';

  const _phase_46 = (() => {
    const phase = '46';
    const name = 'add-freight-required-to-enquiries';

    async function up(queryInterface: QueryInterface): Promise<void> {
      const transaction = await queryInterface.sequelize.transaction();
      try {
        await queryInterface.addColumn(
          'enquiries',
          'freight_required',
          {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false,
          },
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
        await queryInterface.removeColumn('enquiries', 'freight_required', {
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

  const _phase_47 = (() => {
    const phase = '47';
    const name = 'transport-enquiry-hides';

    async function up(queryInterface: QueryInterface): Promise<void> {
      const transaction = await queryInterface.sequelize.transaction();
      try {
        await queryInterface.createTable(
          'transport_enquiry_hides',
          {
            id: {
              type: DataTypes.INTEGER,
              primaryKey: true,
              autoIncrement: true,
              allowNull: false,
            },
            user_id: {
              type: DataTypes.INTEGER,
              allowNull: false,
              references: { model: 'users', key: 'id' },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            company_id: {
              type: DataTypes.INTEGER,
              allowNull: false,
              references: { model: 'companies', key: 'id' },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            enquiry_id: {
              type: DataTypes.UUID,
              allowNull: false,
              references: { model: 'enquiries', key: 'id' },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            created_at: {
              type: DataTypes.DATE,
              allowNull: false,
              defaultValue: DataTypes.NOW,
            },
          },
          { transaction },
        );
        await queryInterface.addIndex(
          'transport_enquiry_hides',
          ['user_id', 'company_id', 'enquiry_id'],
          {
            unique: true,
            name: 'transport_enquiry_hides_user_company_enquiry_unique',
            transaction,
          },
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
        await queryInterface.dropTable('transport_enquiry_hides', {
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

  const _phase_55 = (() => {
    const phase = '55';
    const name = 'add-broker-to-enquiries';

    async function up(queryInterface: QueryInterface): Promise<void> {
      const transaction = await queryInterface.sequelize.transaction();
      try {
        await queryInterface.sequelize.query(
          `ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS broker_role_id INTEGER REFERENCES partner_roles(id) ON DELETE SET NULL;`,
          { transaction },
        );
        await queryInterface.sequelize.query(
          `ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS broker_id INTEGER REFERENCES partners(id) ON DELETE SET NULL;`,
          { transaction },
        );
        await queryInterface.sequelize.query(
          `CREATE INDEX IF NOT EXISTS enquiries_broker_role_id ON enquiries(broker_role_id);`,
          { transaction },
        );
        await queryInterface.sequelize.query(
          `CREATE INDEX IF NOT EXISTS enquiries_broker_id ON enquiries(broker_id);`,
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
          `DROP INDEX IF EXISTS enquiries_broker_id;`,
          { transaction },
        );
        await queryInterface.sequelize.query(
          `DROP INDEX IF EXISTS enquiries_broker_role_id;`,
          { transaction },
        );
        await queryInterface.sequelize.query(
          `ALTER TABLE enquiries DROP COLUMN IF EXISTS broker_id;`,
          { transaction },
        );
        await queryInterface.sequelize.query(
          `ALTER TABLE enquiries DROP COLUMN IF EXISTS broker_role_id;`,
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

  const _phase_59 = (() => {
    const phase = '59';
    const name = 'add-offer-amount-to-enquiries';

    async function up(queryInterface: QueryInterface): Promise<void> {
      const transaction = await queryInterface.sequelize.transaction();
      try {
        await queryInterface.sequelize.query(
          `ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS offer_amount INTEGER;`,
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
          `ALTER TABLE enquiries DROP COLUMN IF EXISTS offer_amount;`,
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

  const _phase_60 = (() => {
    const phase = '60';
    const name = 'enquiry-activity-logs';

    async function up(queryInterface: QueryInterface): Promise<void> {
      const transaction = await queryInterface.sequelize.transaction();
      try {
        await queryInterface.sequelize.query(
          `
          CREATE TABLE IF NOT EXISTS enquiry_activity_logs (
            id BIGSERIAL PRIMARY KEY,
            enquiry_id UUID NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,
            activity_type VARCHAR(50) NOT NULL,
            message TEXT,
            bid_amount DECIMAL(15, 4),
            offer_amount DECIMAL(15, 4),
            currency VARCHAR(10),
            changed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
            whatsapp_message_id VARCHAR(255),
            metadata JSONB,
            created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
          );

          CREATE INDEX IF NOT EXISTS idx_enquiry_activity_logs_enquiry_id ON enquiry_activity_logs(enquiry_id);
          CREATE INDEX IF NOT EXISTS idx_enquiry_activity_logs_activity_type ON enquiry_activity_logs(activity_type);
          CREATE INDEX IF NOT EXISTS idx_enquiry_activity_logs_created_at ON enquiry_activity_logs(created_at);
          `,
          { transaction },
        );

        // Backfill ENQUIRY_CREATED for existing enquiries so timeline is immediately populated
        await queryInterface.sequelize.query(
          `
          INSERT INTO enquiry_activity_logs (
            enquiry_id,
            activity_type,
            bid_amount,
            offer_amount,
            currency,
            changed_by_user_id,
            metadata,
            created_at
          )
          SELECT 
            e.id,
            'ENQUIRY_CREATED',
            e.buying_interest,
            e.offer_amount,
            e.bid_currency,
            e.created_by,
            jsonb_build_object(
              'enquiryNo', e.enquiry_no,
              'productName', p.name,
              'partnerName', part.entity_name,
              'creatorName', u.name,
              'quantity', e.quantity
            ),
            e.created_at
          FROM enquiries e
          LEFT JOIN products p ON e.product_id = p.id
          LEFT JOIN partners part ON e.partner_id = part.id
          LEFT JOIN users u ON e.created_by = u.id
          WHERE NOT EXISTS (
            SELECT 1 FROM enquiry_activity_logs a 
            WHERE a.enquiry_id = e.id AND a.activity_type = 'ENQUIRY_CREATED'
          );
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
      const transaction = await queryInterface.sequelize.transaction();
      try {
        await queryInterface.sequelize.query(
          `DROP TABLE IF EXISTS enquiry_activity_logs CASCADE;`,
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

  const _phase_62 = (() => {
    const phase = '62';
    const name = 'add-closure-details-to-enquiries';

    async function up(queryInterface: QueryInterface): Promise<void> {
      const transaction = await queryInterface.sequelize.transaction();
      try {
        // Add closure columns to enquiries
        await queryInterface.sequelize.query(
          `ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS closure_reason VARCHAR(255);`,
          { transaction },
        );
        await queryInterface.sequelize.query(
          `ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS closure_remark TEXT;`,
          { transaction },
        );
        await queryInterface.sequelize.query(
          `ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS closed_by INTEGER REFERENCES users(id) ON DELETE SET NULL;`,
          { transaction },
        );
        await queryInterface.sequelize.query(
          `ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS closed_at TIMESTAMP WITH TIME ZONE;`,
          { transaction },
        );

        // Add closure columns to partner_followups
        await queryInterface.sequelize.query(
          `ALTER TABLE partner_followups ADD COLUMN IF NOT EXISTS closure_reason VARCHAR(255);`,
          { transaction },
        );
        await queryInterface.sequelize.query(
          `ALTER TABLE partner_followups ADD COLUMN IF NOT EXISTS closure_remark TEXT;`,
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
          `ALTER TABLE enquiries DROP COLUMN IF EXISTS closure_reason;`,
          { transaction },
        );
        await queryInterface.sequelize.query(
          `ALTER TABLE enquiries DROP COLUMN IF EXISTS closure_remark;`,
          { transaction },
        );
        await queryInterface.sequelize.query(
          `ALTER TABLE enquiries DROP COLUMN IF EXISTS closed_by;`,
          { transaction },
        );
        await queryInterface.sequelize.query(
          `ALTER TABLE enquiries DROP COLUMN IF EXISTS closed_at;`,
          { transaction },
        );

        await queryInterface.sequelize.query(
          `ALTER TABLE partner_followups DROP COLUMN IF EXISTS closure_reason;`,
          { transaction },
        );
        await queryInterface.sequelize.query(
          `ALTER TABLE partner_followups DROP COLUMN IF EXISTS closure_remark;`,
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

  const _phase_111 = (() => {
    const phase = '111';
    const name = 'enquiry-destination-locations';

    async function up(queryInterface: QueryInterface): Promise<void> {
      await queryInterface.createTable(
        'destination_locations',
        {
          id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
            allowNull: false,
          },
          country_id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: { model: 'countries', key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
          },
          city_name: {
            type: DataTypes.STRING(150),
            allowNull: false,
          },
          place_name: {
            type: DataTypes.STRING(150),
            allowNull: true,
          },
          created_at: {
            type: DataTypes.DATE,
            allowNull: false,
          },
          updated_at: {
            type: DataTypes.DATE,
            allowNull: false,
          },
        },
        { ifNotExists: true } as any,
      );
      await queryInterface.sequelize.query(
        `CREATE INDEX IF NOT EXISTS destination_locations_country_city_idx
         ON destination_locations (country_id, city_name)`,
      );
    }

    async function down(queryInterface: QueryInterface): Promise<void> {
      await queryInterface.sequelize.query(
        'DROP TABLE IF EXISTS destination_locations',
      );
    }
    return { up, down };
  })();

  async function up(queryInterface: QueryInterface): Promise<void> {
    await _phase_46.up(queryInterface);
    await _phase_47.up(queryInterface);
    await _phase_55.up(queryInterface);
    await _phase_59.up(queryInterface);
    await _phase_60.up(queryInterface);
    await _phase_62.up(queryInterface);
    await _phase_111.up(queryInterface);
  }

  async function down(queryInterface: QueryInterface): Promise<void> {
    let hasError = false;
    let firstError: any;
    try {
      await (
        _phase_111.down as (queryInterface: QueryInterface) => Promise<void>
      )(queryInterface);
    } catch (error) {
      if (!hasError) {
        hasError = true;
        firstError = error;
      }
    }
    try {
      await (
        _phase_62.down as (queryInterface: QueryInterface) => Promise<void>
      )(queryInterface);
    } catch (error) {
      if (!hasError) {
        hasError = true;
        firstError = error;
      }
    }
    try {
      await (
        _phase_60.down as (queryInterface: QueryInterface) => Promise<void>
      )(queryInterface);
    } catch (error) {
      if (!hasError) {
        hasError = true;
        firstError = error;
      }
    }
    try {
      await (
        _phase_59.down as (queryInterface: QueryInterface) => Promise<void>
      )(queryInterface);
    } catch (error) {
      if (!hasError) {
        hasError = true;
        firstError = error;
      }
    }
    try {
      await (
        _phase_55.down as (queryInterface: QueryInterface) => Promise<void>
      )(queryInterface);
    } catch (error) {
      if (!hasError) {
        hasError = true;
        firstError = error;
      }
    }
    try {
      await (
        _phase_47.down as (queryInterface: QueryInterface) => Promise<void>
      )(queryInterface);
    } catch (error) {
      if (!hasError) {
        hasError = true;
        firstError = error;
      }
    }
    try {
      await (
        _phase_46.down as (queryInterface: QueryInterface) => Promise<void>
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
