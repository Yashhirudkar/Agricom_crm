import { QueryInterface, DataTypes, QueryTypes } from 'sequelize';

export const phase = '18';
export const name = 'Company settings (consolidated)';

const _phase_28 = (() => {
  const phase = '28';
  const name = 'company-whatsapp';

  const up = async (queryInterface: any) => {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.addColumn(
        'companies',
        'whatsappEnabled',
        {
          type: queryInterface.sequelize.Sequelize.BOOLEAN,
          allowNull: false,
          defaultValue: false,
        },
        { transaction },
      );

      await queryInterface.addColumn(
        'companies',
        'whatsappGroupId',
        {
          type: queryInterface.sequelize.Sequelize.STRING(255),
          allowNull: true,
        },
        { transaction },
      );

      await queryInterface.addColumn(
        'companies',
        'whatsappGroupName',
        {
          type: queryInterface.sequelize.Sequelize.STRING(255),
          allowNull: true,
        },
        { transaction },
      );

      await queryInterface.addColumn(
        'companies',
        'whatsappConnectedAt',
        {
          type: queryInterface.sequelize.Sequelize.DATE,
          allowNull: true,
        },
        { transaction },
      );

      await transaction.commit();
    } catch (err) {
      await transaction.rollback();
      throw err;
    }
  };

  const down = async (queryInterface: any) => {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.removeColumn('companies', 'whatsappEnabled', {
        transaction,
      });
      await queryInterface.removeColumn('companies', 'whatsappGroupId', {
        transaction,
      });
      await queryInterface.removeColumn('companies', 'whatsappGroupName', {
        transaction,
      });
      await queryInterface.removeColumn('companies', 'whatsappConnectedAt', {
        transaction,
      });

      await transaction.commit();
    } catch (err) {
      await transaction.rollback();
      throw err;
    }
  };
  return { up, down };
})();

const _phase_39 = (() => {
  const phase = '39';
  const name = 'add-display-order-to-companies';

  async function up(queryInterface: QueryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.addColumn(
        'companies',
        'display_order',
        {
          type: DataTypes.INTEGER,
          allowNull: true,
          defaultValue: 0,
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
      await queryInterface.removeColumn('companies', 'display_order', {
        transaction,
      });
      await transaction.commit();
    } catch (err) {
      await transaction.rollback();
      throw err;
    }
  }
  return { up, down };
})();

export async function up(queryInterface: QueryInterface): Promise<void> {
  await _phase_28.up(queryInterface);
  await _phase_39.up(queryInterface);
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  let hasError = false;
  let firstError: any;
  try {
    await (_phase_39.down as (queryInterface: QueryInterface) => Promise<void>)(
      queryInterface,
    );
  } catch (error) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
  }
  try {
    await (_phase_28.down as (queryInterface: QueryInterface) => Promise<void>)(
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
