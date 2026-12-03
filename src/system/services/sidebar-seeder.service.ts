import { Injectable, OnApplicationBootstrap, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { SidebarFolder } from '../models/sidebar-folder.model';
import { SidebarItem } from '../models/sidebar-item.model';
import { measureStartupStep } from '../../common/startup-timing';

@Injectable()
export class SidebarSeederService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SidebarSeederService.name);

  constructor(
    @InjectModel(SidebarFolder)
    private readonly sidebarFolderModel: typeof SidebarFolder,
    @InjectModel(SidebarItem)
    private readonly sidebarItemModel: typeof SidebarItem,
  ) {}

  async onApplicationBootstrap() {
    await measureStartupStep('SidebarSeederService.initialize()', async () => {
      try {
        const folderCount = await this.sidebarFolderModel.count();
        if (folderCount === 0) {
          this.logger.log(
            'No sidebar configuration found. Seeding default structure...',
          );
          await this.seedDefaultStructure();
        }

        await this.syncHrPoliciesSidebarItem();
        await this.syncShipmentsSidebarItem();
        await this.syncStockManagementSidebarItem();
        await this.syncSalesContractsSidebarItem();
        await this.syncConfirmedOrdersSidebarItem();
        await this.syncRemoveOrdersSidebarItem();
        await this.syncReportsSidebarItem();
        await this.syncDocumentsSidebarItem();
        await this.syncAccountsSidebarItems();
      } catch (error) {
        this.logger.error('Failed to seed or sync sidebar structure', error);
      }
    });
  }

  private async seedDefaultStructure() {
    try {
      // 1. Workspace
      const workspaceFolder = await this.sidebarFolderModel.create({
        name: 'Workspace',
        icon_name: 'LayoutGrid',
        sort_order: 10,
        is_active: true,
      });

      await this.sidebarItemModel.bulkCreate([
        {
          name: 'Dashboard',
          route: '/',
          icon_name: 'LayoutGrid',
          folder_id: workspaceFolder.id,
          sort_order: 10,
          is_active: true,
          permission_link: null,
        },
        {
          name: 'Profile',
          route: '/profile',
          icon_name: 'User',
          folder_id: workspaceFolder.id,
          sort_order: 20,
          is_active: true,
          permission_link: null,
        },
        {
          name: 'Holidays',
          route: '/holidays',
          icon_name: 'Calendar',
          folder_id: workspaceFolder.id,
          sort_order: 30,
          is_active: true,
          permission_link: null,
        },
        {
          name: 'Tasks',
          route: '/tasks',
          icon_name: 'CheckSquare',
          folder_id: workspaceFolder.id,
          sort_order: 40,
          is_active: true,
          permission_link: null,
        },
      ] as any[]);

      // 2. HR Management
      const hrFolder = await this.sidebarFolderModel.create({
        name: 'HR Management',
        icon_name: 'Users',
        sort_order: 20,
        is_active: true,
      });

      await this.sidebarItemModel.bulkCreate([
        {
          name: 'Employees',
          route: '/employees',
          icon_name: 'UsersRound',
          folder_id: hrFolder.id,
          sort_order: 10,
          is_active: true,
          permission_link: 'employees:read',
        },
        {
          name: 'Departments',
          route: '/departments',
          icon_name: 'Building2',
          folder_id: hrFolder.id,
          sort_order: 20,
          is_active: true,
          permission_link: 'departments:read',
        },
        {
          name: 'Designations',
          route: '/designations',
          icon_name: 'Badge',
          folder_id: hrFolder.id,
          sort_order: 30,
          is_active: true,
          permission_link: 'designations:read',
        },
        {
          name: 'Org Chart',
          route: '/org-chart',
          icon_name: 'Network',
          folder_id: hrFolder.id,
          sort_order: 40,
          is_active: true,
          permission_link: null,
        },
        {
          name: 'HR Policies',
          route: '/hr-policies',
          icon_name: 'FileText',
          folder_id: hrFolder.id,
          sort_order: 50,
          is_active: true,
          permission_link: 'hrpolicy:read',
        },
      ] as any[]);

      // 3. Attendance
      const attFolder = await this.sidebarFolderModel.create({
        name: 'Attendance',
        icon_name: 'Clock',
        sort_order: 30,
        is_active: true,
      });

      await this.sidebarItemModel.bulkCreate([
        {
          name: 'Dashboard',
          route: '/attendance',
          icon_name: 'LayoutDashboard',
          folder_id: attFolder.id,
          sort_order: 10,
          is_active: true,
          permission_link: 'attendance_dashboard:read',
        },
        {
          name: 'My Attendance',
          route: '/attendance/my-attendance',
          icon_name: 'Timer',
          folder_id: attFolder.id,
          sort_order: 20,
          is_active: true,
          permission_link: 'attendance_activity:read',
        },
        {
          name: 'Shifts',
          route: '/attendance/shifts',
          icon_name: 'CalendarClock',
          folder_id: attFolder.id,
          sort_order: 30,
          is_active: true,
          permission_link: 'attendance_shifts:assign_shift',
        },
        {
          name: 'Corrections',
          route: '/attendance/corrections',
          icon_name: 'ClipboardEdit',
          folder_id: attFolder.id,
          sort_order: 40,
          is_active: true,
          permission_link: 'attendance_regularization:read',
        },
        {
          name: 'Reports',
          route: '/attendance/reports',
          icon_name: 'BarChart',
          folder_id: attFolder.id,
          sort_order: 50,
          is_active: true,
          permission_link: 'attendance_summary:read',
        },
      ] as any[]);

      // 4. Leave Management
      const leaveFolder = await this.sidebarFolderModel.create({
        name: 'Leave Management',
        icon_name: 'Calendar',
        sort_order: 40,
        is_active: true,
      });

      await this.sidebarItemModel.bulkCreate([
        {
          name: 'Leaves',
          route: '/leaves',
          icon_name: 'FolderCheck',
          folder_id: leaveFolder.id,
          sort_order: 10,
          is_active: true,
          permission_link: 'leave:read',
        },
        {
          name: 'Approvals',
          route: '/leave-approvals',
          icon_name: 'CheckCircle',
          folder_id: leaveFolder.id,
          sort_order: 20,
          is_active: true,
          permission_link: 'leave:approve',
        },
        {
          name: 'Leave Types',
          route: '/leave-types',
          icon_name: 'ClipboardList',
          folder_id: leaveFolder.id,
          sort_order: 30,
          is_active: true,
          permission_link: 'leave_types:read',
        },
        {
          name: 'My Leaves',
          route: '/my-leaves',
          icon_name: 'Plane',
          folder_id: leaveFolder.id,
          sort_order: 40,
          is_active: true,
          permission_link: 'leave:create',
        },
      ] as any[]);

      // 5. Administration
      const adminFolder = await this.sidebarFolderModel.create({
        name: 'Administration',
        icon_name: 'Building',
        sort_order: 50,
        is_active: true,
      });

      await this.sidebarItemModel.bulkCreate([
        {
          name: 'Clients',
          route: '/clients',
          icon_name: 'Globe',
          folder_id: adminFolder.id,
          sort_order: 5,
          is_active: true,
          permission_link: 'clients:read',
        },
        {
          name: 'Companies',
          route: '/companies',
          icon_name: 'Building',
          folder_id: adminFolder.id,
          sort_order: 10,
          is_active: true,
          permission_link: 'companies:read',
        },
        {
          name: 'Users',
          route: '/users',
          icon_name: 'Users',
          folder_id: adminFolder.id,
          sort_order: 20,
          is_active: true,
          permission_link: 'users:read',
        },
        {
          name: 'Roles',
          route: '/roles',
          icon_name: 'Shield',
          folder_id: adminFolder.id,
          sort_order: 30,
          is_active: true,
          permission_link: 'roles:read',
        },
        {
          name: 'Sidebar Builder',
          route: '/sidebar-builder',
          icon_name: 'Layout',
          folder_id: adminFolder.id,
          sort_order: 40,
          is_active: true,
          permission_link: 'sidebar_builder:read',
        },
        {
          name: 'Matrix Builder',
          route: '/matrix-builder',
          icon_name: 'Grid',
          folder_id: adminFolder.id,
          sort_order: 50,
          is_active: true,
          permission_link: 'matrix_builder:read',
        },
      ] as any[]);

      // 6. Masters
      const mastersFolder = await this.sidebarFolderModel.create({
        name: 'Masters',
        icon_name: 'Database',
        sort_order: 60,
        is_active: true,
      });

      await this.sidebarItemModel.bulkCreate([
        {
          name: 'Categories',
          route: '/masters/categories',
          icon_name: 'Tag',
          folder_id: mastersFolder.id,
          sort_order: 20,
          is_active: true,
          permission_link: 'categories:read',
        },
        {
          name: 'Products',
          route: '/masters/products',
          icon_name: 'Package',
          folder_id: mastersFolder.id,
          sort_order: 30,
          is_active: true,
          permission_link: 'products:read',
        },
        {
          name: 'Partner Roles',
          route: '/masters/partner-roles',
          icon_name: 'Users',
          folder_id: mastersFolder.id,
          sort_order: 40,
          is_active: true,
          permission_link: 'partner_roles:read',
        },
        {
          name: 'Bag Specifications',
          route: '/masters/bag-specifications',
          icon_name: 'ShoppingBag',
          folder_id: mastersFolder.id,
          sort_order: 50,
          is_active: true,
          permission_link: 'bag_specifications:read',
        },
        {
          name: 'Bag Master',
          route: '/masters/bag-specifications',
          icon_name: 'ShoppingBag',
          folder_id: mastersFolder.id,
          sort_order: 70,
          is_active: true,
          permission_link: 'bag_specifications:read',
        },
        {
          name: 'Sales Masters',
          route: '/masters/sales',
          icon_name: 'TrendingUp',
          folder_id: mastersFolder.id,
          sort_order: 80,
          is_active: true,
          permission_link: 'sales_masters:read',
        },
        {
          name: 'Partners Master',
          route: '/masters/partners',
          icon_name: 'Contact',
          folder_id: mastersFolder.id,
          sort_order: 90,
          is_active: true,
          permission_link: 'partners:read',
        },
        {
          name: 'Notification Master',
          route: '/masters/notifications',
          icon_name: 'BellRing',
          folder_id: mastersFolder.id,
          sort_order: 100,
          is_active: true,
          permission_link: 'notification:manage',
        },
      ] as any[]);

      // 7. Enquiries
      const enquiriesFolder = await this.sidebarFolderModel.create({
        name: 'Enquiries',
        icon_name: 'HelpCircle',
        sort_order: 70,
        is_active: true,
      });

      await this.sidebarItemModel.bulkCreate([
        {
          name: 'Enquiries',
          route: '/enquiries',
          icon_name: 'MessageSquareCode',
          folder_id: enquiriesFolder.id,
          sort_order: 10,
          is_active: true,
          permission_link: 'enquiries:read',
        },
        {
          name: 'Orders',
          route: '/sales-contracts/confirmed-orders',
          icon_name: 'FileSpreadsheet',
          folder_id: enquiriesFolder.id,
          sort_order: 20,
          is_active: true,
          permission_link: 'confirmed_orders:view',
        },
        {
          name: 'Follow-ups',
          route: '/follow-ups',
          icon_name: 'CalendarDays',
          folder_id: enquiriesFolder.id,
          sort_order: 30,
          is_active: true,
          permission_link: 'follow_up:read',
        },
      ] as any[]);

      // 8. Sales
      const salesFolder = await this.sidebarFolderModel.create({
        name: 'Sales',
        icon_name: 'LineChart',
        sort_order: 80,
        is_active: true,
      });

      await this.sidebarItemModel.bulkCreate([
        {
          name: 'Sales Contracts',
          route: '/sales-contracts',
          icon_name: 'FileCheck2',
          folder_id: salesFolder.id,
          sort_order: 10,
          is_active: true,
          permission_link: 'sales_contracts:read',
        },
        {
          name: 'Shipments',
          route: '/sales/shipments',
          icon_name: 'Ship',
          folder_id: salesFolder.id,
          sort_order: 20,
          is_active: true,
          permission_link: 'shipments:view',
        },
        {
          name: 'Stock Management',
          route: '/sales/stock',
          icon_name: 'Layers',
          folder_id: salesFolder.id,
          sort_order: 30,
          is_active: true,
          permission_link: 'stock_management:view',
        },
      ] as any[]);

      this.logger.log('Sidebar default structure seeded successfully.');
    } catch (error) {
      this.logger.error('Failed to seed sidebar structure', error);
    }
  }

  private async syncHrPoliciesSidebarItem() {
    try {
      const items = await this.sidebarItemModel.findAll({
        where: { route: '/hr-policies' },
      });

      let itemId: number | null = null;

      if (items.length > 0) {
        for (const item of items) {
          if (item.permission_link !== 'hrpolicy:read') {
            item.permission_link = 'hrpolicy:read';
            await item.save();
            this.logger.log(
              `Updated sidebar item ${item.id} (${item.route}) permission_link to hrpolicy:read`,
            );
          }
          itemId = item.id;
        }
      } else {
        let hrFolder = await this.sidebarFolderModel.findOne({
          where: { name: 'HR Management' },
        });

        if (!hrFolder) {
          hrFolder = await this.sidebarFolderModel.create({
            name: 'HR Management',
            icon_name: 'Users',
            sort_order: 20,
            is_active: true,
          });
        }

        const newItem = await this.sidebarItemModel.create({
          name: 'HR Policies',
          route: '/hr-policies',
          icon_name: 'FileText',
          folder_id: hrFolder.id,
          sort_order: 50,
          is_active: true,
          permission_link: 'hrpolicy:read',
        });

        itemId = newItem.id;
        this.logger.log(
          'Created /hr-policies sidebar item with hrpolicy:read permission_link',
        );
      }

      const seq = this.sidebarItemModel.sequelize;
      if (itemId && seq) {
        const clients = (await seq.query(`SELECT id FROM clients;`, {
          type: 'SELECT',
        })) as any[];

        for (const client of clients) {
          await seq
            .query(
              `INSERT INTO client_item_access (client_id, item_id, "createdAt", "updatedAt")
             VALUES (:clientId, :itemId, NOW(), NOW())
             ON CONFLICT (client_id, item_id) DO NOTHING;`,
              { replacements: { clientId: client.id, itemId } },
            )
            .catch(() => {});
        }
      }
    } catch (err) {
      this.logger.error('Failed to sync HR Policies sidebar item', err);
    }
  }

  private async syncShipmentsSidebarItem() {
    try {
      let salesFolder = await this.sidebarFolderModel.findOne({
        where: { name: 'Sales' },
      });

      if (!salesFolder) {
        salesFolder = await this.sidebarFolderModel.create({
          name: 'Sales',
          icon_name: 'LineChart',
          sort_order: 80,
          is_active: true,
        });
      }

      const items = await this.sidebarItemModel.findAll({
        where: { route: '/sales/shipments' },
      });

      let itemId: number | null = null;

      if (items.length > 0) {
        for (const item of items) {
          let modified = false;
          if (item.name !== 'Shipments') {
            item.name = 'Shipments';
            modified = true;
          }
          if (item.folder_id !== salesFolder.id) {
            item.folder_id = salesFolder.id;
            modified = true;
          }
          if (item.permission_link !== 'shipments:view') {
            item.permission_link = 'shipments:view';
            modified = true;
          }
          if (item.icon_name !== 'Ship') {
            item.icon_name = 'Ship';
            modified = true;
          }
          if (!item.is_active) {
            item.is_active = true;
            modified = true;
          }
          if (modified) {
            await item.save();
            this.logger.log(
              `Updated sidebar item ${item.id} (/sales/shipments)`,
            );
          }
          itemId = item.id;
        }
      } else {
        const newItem = await this.sidebarItemModel.create({
          name: 'Shipments',
          route: '/sales/shipments',
          icon_name: 'Ship',
          folder_id: salesFolder.id,
          sort_order: 20,
          is_active: true,
          permission_link: 'shipments:view',
        });

        itemId = newItem.id;
        this.logger.log(
          'Created /sales/shipments sidebar item with shipments:view permission_link',
        );
      }

      const seq = this.sidebarItemModel.sequelize;
      if (itemId && seq) {
        const clients = (await seq.query(`SELECT id FROM clients;`, {
          type: 'SELECT',
        })) as any[];

        for (const client of clients) {
          await seq
            .query(
              `INSERT INTO client_item_access (client_id, item_id, "createdAt", "updatedAt")
             VALUES (:clientId, :itemId, NOW(), NOW())
             ON CONFLICT (client_id, item_id) DO NOTHING;`,
              { replacements: { clientId: client.id, itemId } },
            )
            .catch(() => {});

          await seq
            .query(
              `INSERT INTO client_folder_access (client_id, folder_id, "createdAt", "updatedAt")
             VALUES (:clientId, :folderId, NOW(), NOW())
             ON CONFLICT (client_id, folder_id) DO NOTHING;`,
              {
                replacements: { clientId: client.id, folderId: salesFolder.id },
              },
            )
            .catch(() => {});
        }
      }
    } catch (err) {
      this.logger.error('Failed to sync Shipments sidebar item', err);
    }
  }

  private async syncSalesContractsSidebarItem() {
    try {
      const items = await this.sidebarItemModel.findAll({
        where: { route: '/sales-contracts' },
      });

      if (items.length > 0) {
        let itemId: number | null = null;
        for (const item of items) {
          let modified = false;
          if (item.permission_link !== 'sales_contracts:read') {
            item.permission_link = 'sales_contracts:read';
            modified = true;
          }
          if (item.is_active !== true) {
            item.is_active = true;
            modified = true;
          }
          if (modified) {
            await item.save();
            this.logger.log(`Updated Sales Contracts sidebar item`);
          }
          itemId = item.id;
        }

        const seq = this.sidebarItemModel.sequelize;
        if (itemId && seq) {
          const clients = (await seq.query(`SELECT id FROM clients;`, {
            type: 'SELECT',
          })) as any[];

          for (const client of clients) {
            try {
              const existing = (await seq.query(
                `SELECT id FROM client_item_access WHERE client_id = :clientId AND item_id = :itemId LIMIT 1;`,
                {
                  replacements: { clientId: client.id, itemId },
                  type: 'SELECT',
                },
              )) as any[];

              if (existing.length === 0) {
                await seq.query(
                  `INSERT INTO client_item_access (client_id, item_id, "created_at")
                   VALUES (:clientId, :itemId, NOW());`,
                  { replacements: { clientId: client.id, itemId } },
                );
              }
            } catch (e) {
              // Ignore
            }
          }
        }
      }
    } catch (err) {
      this.logger.error('Failed to sync Sales Contracts sidebar item', err);
    }
  }

  private async syncStockManagementSidebarItem() {
    try {
      let salesFolder = await this.sidebarFolderModel.findOne({
        where: { name: 'Sales' },
      });

      if (!salesFolder) {
        salesFolder = await this.sidebarFolderModel.create({
          name: 'Sales',
          icon_name: 'LineChart',
          sort_order: 80,
          is_active: true,
        });
      }

      const items = await this.sidebarItemModel.findAll({
        where: { route: '/sales/stock' },
      });

      if (items.length > 0) {
        for (const item of items) {
          let modified = false;
          if (item.name !== 'Stock Management') {
            item.name = 'Stock Management';
            modified = true;
          }
          if (item.folder_id !== salesFolder.id) {
            item.folder_id = salesFolder.id;
            modified = true;
          }
          if (item.icon_name !== 'Layers') {
            item.icon_name = 'Layers';
            modified = true;
          }
          if (item.permission_link !== 'stock_management:view') {
            item.permission_link = 'stock_management:view';
            modified = true;
          }
          if (!item.is_active) {
            item.is_active = true;
            modified = true;
          }
          if (modified) await item.save();
        }
      } else {
        await this.sidebarItemModel.create({
          name: 'Stock Management',
          route: '/sales/stock',
          icon_name: 'Layers',
          folder_id: salesFolder.id,
          sort_order: 30,
          is_active: true,
          permission_link: 'stock_management:view',
        });
        this.logger.log(
          'Created /sales/stock sidebar item with stock_management:view permission_link',
        );
      }
    } catch (err) {
      this.logger.error('Failed to sync Stock Management sidebar item', err);
    }
  }

  private async syncConfirmedOrdersSidebarItem() {
    try {
      const enquiriesFolder = await this.sidebarFolderModel.findOne({
        where: { name: 'Enquiries' },
      });

      if (!enquiriesFolder) {
        return;
      }

      const items = await this.sidebarItemModel.findAll({
        where: { route: '/sales-contracts/confirmed-orders' },
      });

      let itemId: number | null = null;

      if (items.length === 0) {
        const newItem = await this.sidebarItemModel.create({
          name: 'Orders',
          route: '/sales-contracts/confirmed-orders',
          icon_name: 'FileSpreadsheet',
          folder_id: enquiriesFolder.id,
          sort_order: 20,
          is_active: true,
          permission_link: 'confirmed_orders:view',
        });

        itemId = newItem.id;
        this.logger.log(
          'Created /sales-contracts/confirmed-orders sidebar item in Enquiries as Orders',
        );
      } else {
        for (const item of items) {
          let modified = false;
          if (item.name !== 'Orders') {
            item.name = 'Orders';
            modified = true;
          }
          if (item.folder_id !== enquiriesFolder.id) {
            item.folder_id = enquiriesFolder.id;
            modified = true;
          }
          if (item.icon_name !== 'FileSpreadsheet') {
            item.icon_name = 'FileSpreadsheet';
            modified = true;
          }
          if (item.sort_order !== 20) {
            item.sort_order = 20;
            modified = true;
          }
          if (item.permission_link !== 'confirmed_orders:view') {
            item.permission_link = 'confirmed_orders:view';
            modified = true;
          }
          if (item.is_active !== true) {
            item.is_active = true;
            modified = true;
          }
          if (modified) {
            await item.save();
            this.logger.log(
              `Updated Confirmed Orders sidebar item to Orders under Enquiries`,
            );
          }
          itemId = item.id;
        }
      }

      const seq = this.sidebarItemModel.sequelize;
      if (itemId && seq) {
        const clients = (await seq.query(`SELECT id FROM clients;`, {
          type: 'SELECT',
        })) as any[];

        for (const client of clients) {
          try {
            const existing = (await seq.query(
              `SELECT id FROM client_item_access WHERE client_id = :clientId AND item_id = :itemId LIMIT 1;`,
              { replacements: { clientId: client.id, itemId }, type: 'SELECT' },
            )) as any[];

            if (existing.length === 0) {
              await seq.query(
                `INSERT INTO client_item_access (client_id, item_id, "createdAt", "updatedAt")
                 VALUES (:clientId, :itemId, NOW(), NOW());`,
                { replacements: { clientId: client.id, itemId } },
              );
            }

            // Also ensure client has access to Enquiries folder
            const existingFolder = (await seq.query(
              `SELECT id FROM client_folder_access WHERE client_id = :clientId AND folder_id = :folderId LIMIT 1;`,
              {
                replacements: {
                  clientId: client.id,
                  folderId: enquiriesFolder.id,
                },
                type: 'SELECT',
              },
            )) as any[];
            if (existingFolder.length === 0) {
              await seq.query(
                `INSERT INTO client_folder_access (client_id, folder_id, "createdAt", "updatedAt")
                 VALUES (:clientId, :folderId, NOW(), NOW());`,
                {
                  replacements: {
                    clientId: client.id,
                    folderId: enquiriesFolder.id,
                  },
                },
              );
            }
          } catch (e) {
            // Ignore
          }
        }
      }
    } catch (err) {
      this.logger.error('Failed to sync Confirmed Orders sidebar item', err);
    }
  }

  private async syncRemoveOrdersSidebarItem() {
    try {
      const items = await this.sidebarItemModel.findAll({
        where: { route: '/enquiries/view-orders' },
      });
      for (const item of items) {
        if (item.is_active !== false) {
          item.is_active = false;
          await item.save();
          this.logger.log(`Disabled Orders sidebar item`);
        }
      }
    } catch (err) {
      this.logger.error('Failed to disable Orders sidebar item', err);
    }
  }

  private async syncReportsSidebarItem() {
    try {
      const folder = await this.sidebarFolderModel.findOne({
        where: { name: 'Reports' },
      });

      let folderId: number;

      if (!folder) {
        const newFolder = await this.sidebarFolderModel.create({
          name: 'Reports',
          icon_name: 'bar-chart-2',
          sort_order: 100,
          is_active: true,
        });
        folderId = newFolder.id;
        this.logger.log('Created Reports sidebar folder');
      } else {
        folderId = folder.id;
      }

      const item = await this.sidebarItemModel.findOne({
        where: { route: '/reports/sales' },
      });

      let finalItemId: number | null = null;
      if (!item) {
        const newItem = await this.sidebarItemModel.create({
          name: 'Sales Report',
          route: '/reports/sales',
          icon_name: 'trending-up',
          folder_id: folderId,
          sort_order: 10,
          is_active: true,
          permission_link: 'sales_report:view',
        });
        finalItemId = newItem.id;
        this.logger.log('Created Sales Report sidebar item');
      } else {
        finalItemId = item.id;
        if (item.permission_link !== 'sales_report:view') {
          item.permission_link = 'sales_report:view';
          await item.save();
          this.logger.log('Updated Sales Report sidebar item permission_link to sales_report:view');
        }
      }

      const seq = this.sidebarItemModel.sequelize;
      if (finalItemId && seq && folderId) {
        const clients = (await seq.query(`SELECT id FROM clients;`, {
          type: 'SELECT',
        })) as any[];

        for (const client of clients) {
          await seq
            .query(
              `INSERT INTO client_item_access (client_id, item_id, created_at)
               VALUES (:clientId, :itemId, NOW())
               ON CONFLICT (client_id, item_id) DO NOTHING;`,
              { replacements: { clientId: client.id, itemId: finalItemId } },
            )
            .catch(() => {});

          await seq
            .query(
              `INSERT INTO client_folder_access (client_id, folder_id, created_at)
               VALUES (:clientId, :folderId, NOW())
               ON CONFLICT (client_id, folder_id) DO NOTHING;`,
              {
                replacements: { clientId: client.id, folderId },
              },
            )
            .catch(() => {});
        }
      }
    } catch (err) {
      this.logger.error('Failed to sync Reports sidebar item', err);
    }
  }

  private async syncDocumentsSidebarItem() {
    try {
      let docsFolder = await this.sidebarFolderModel.findOne({
        where: { name: 'Documents' },
      });

      if (!docsFolder) {
        docsFolder = await this.sidebarFolderModel.create({
          name: 'Documents',
          icon_name: 'Folder',
          sort_order: 85,
          is_active: true,
          isCollapsible: false,
        } as any);
        this.logger.log('Created Documents sidebar folder');
      }

      // Sync Shipment Stuffing Execution
      const stuffingItems = await this.sidebarItemModel.findAll({
        where: { route: '/documents/shipment-stuffing-execution' },
      });

      let stuffingItemId: number | null = null;

      if (stuffingItems.length > 0) {
        for (const item of stuffingItems) {
          let modified = false;
          if (item.name !== 'Shipment Stuffing Execution') {
            item.name = 'Shipment Stuffing Execution';
            modified = true;
          }
          if (item.folder_id !== docsFolder.id) {
            item.folder_id = docsFolder.id;
            modified = true;
          }
          if (item.icon_name !== 'FileText') {
            item.icon_name = 'FileText';
            modified = true;
          }
          if (item.permission_link !== 'shipment_stuffing_execution:view') {
            item.permission_link = 'shipment_stuffing_execution:view';
            modified = true;
          }
          if (modified) {
            await item.save();
            this.logger.log(`Updated sidebar item ${item.id} (/documents/shipment-stuffing-execution)`);
          }
          stuffingItemId = item.id;
        }
      } else {
        const newItem = await this.sidebarItemModel.create({
          name: 'Shipment Stuffing Execution',
          route: '/documents/shipment-stuffing-execution',
          icon_name: 'FileText',
          folder_id: docsFolder.id,
          sort_order: 10,
          is_active: true,
          permission_link: 'shipment_stuffing_execution:view',
        });
        stuffingItemId = newItem.id;
        this.logger.log(
          'Created /documents/shipment-stuffing-execution sidebar item with shipment_stuffing_execution:view permission_link',
        );
      }

      // Sync Export Invoice
      const invoiceItems = await this.sidebarItemModel.findAll({
        where: { route: '/documents/export-invoices' },
      });

      let invoiceItemId: number | null = null;

      if (invoiceItems.length > 0) {
        for (const item of invoiceItems) {
          let modified = false;
          if (item.name !== 'Export Invoice') {
            item.name = 'Export Invoice';
            modified = true;
          }
          if (item.folder_id !== docsFolder.id) {
            item.folder_id = docsFolder.id;
            modified = true;
          }
          if (item.icon_name !== 'Receipt') {
            item.icon_name = 'Receipt';
            modified = true;
          }
          if (item.permission_link !== 'export_invoice:view') {
            item.permission_link = 'export_invoice:view';
            modified = true;
          }
          if (modified) {
            await item.save();
            this.logger.log(`Updated sidebar item ${item.id} (/documents/export-invoices)`);
          }
          invoiceItemId = item.id;
        }
      } else {
        const newItem = await this.sidebarItemModel.create({
          name: 'Export Invoice',
          route: '/documents/export-invoices',
          icon_name: 'Receipt',
          folder_id: docsFolder.id,
          sort_order: 20,
          is_active: true,
          permission_link: 'export_invoice:view',
        });
        invoiceItemId = newItem.id;
        this.logger.log(
          'Created /documents/export-invoices sidebar item with export_invoice:view permission_link',
        );
      }

      // Sync Packing List
      const packingListItems = await this.sidebarItemModel.findAll({
        where: { route: '/documents/packing-lists' },
      });

      let packingListItemId: number | null = null;

      if (packingListItems.length > 0) {
        for (const item of packingListItems) {
          let modified = false;
          if (item.name !== 'Packing List') {
            item.name = 'Packing List';
            modified = true;
          }
          if (item.folder_id !== docsFolder.id) {
            item.folder_id = docsFolder.id;
            modified = true;
          }
          if (item.icon_name !== 'ClipboardList') {
            item.icon_name = 'ClipboardList';
            modified = true;
          }
          if (item.permission_link !== 'packing_list:view') {
            item.permission_link = 'packing_list:view';
            modified = true;
          }
          if (modified) {
            await item.save();
            this.logger.log(`Updated sidebar item ${item.id} (/documents/packing-lists)`);
          }
          packingListItemId = item.id;
        }
      } else {
        const newItem = await this.sidebarItemModel.create({
          name: 'Packing List',
          route: '/documents/packing-lists',
          icon_name: 'ClipboardList',
          folder_id: docsFolder.id,
          sort_order: 30,
          is_active: true,
          permission_link: 'packing_list:view',
        });
        packingListItemId = newItem.id;
        this.logger.log(
          'Created /documents/packing-lists sidebar item with packing_list:view permission_link',
        );
      }

      const seq = this.sidebarItemModel.sequelize;
      if (seq) {
        const clients = (await seq.query(`SELECT id FROM clients;`, {
          type: 'SELECT',
        })) as any[];

        for (const itemId of [stuffingItemId, invoiceItemId, packingListItemId].filter(Boolean)) {
          for (const client of clients) {
            await seq
              .query(
                `INSERT INTO client_item_access (client_id, item_id, "createdAt", "updatedAt")
                 VALUES (:clientId, :itemId, NOW(), NOW())
                 ON CONFLICT (client_id, item_id) DO NOTHING;`,
                { replacements: { clientId: client.id, itemId } },
              )
              .catch(() => {});

            await seq
              .query(
                `INSERT INTO client_folder_access (client_id, folder_id, "createdAt", "updatedAt")
                 VALUES (:clientId, :folderId, NOW(), NOW())
                 ON CONFLICT (client_id, folder_id) DO NOTHING;`,
                {
                  replacements: { clientId: client.id, folderId: docsFolder.id },
                },
              )
              .catch(() => {});
          }
        }
      }
    } catch (err) {
      this.logger.error('Failed to sync Documents sidebar item', err);
    }
  }

  private async syncAccountsSidebarItems() {
    try {
      let accountsFolder = await this.sidebarFolderModel.findOne({
        where: { name: 'Accounts' },
      });

      if (!accountsFolder) {
        accountsFolder = await this.sidebarFolderModel.create({
          name: 'Accounts',
          icon_name: 'Landmark',
          sort_order: 88,
          is_active: true,
          isCollapsible: true,
        } as any);
      }

      const item = await this.sidebarItemModel.findOne({
        where: { route: '/accounts/bank-management' },
      });
      if (!item) {
        await this.sidebarItemModel.create({
          name: 'Bank Management',
          route: '/accounts/bank-management',
          icon_name: 'Building2',
          folder_id: accountsFolder.id,
          sort_order: 10,
          is_active: true,
          permission_link: 'bank_management:view',
        });
        this.logger.log('Created /accounts/bank-management sidebar item under Accounts');
      }

      // Currency Accounts is managed inside Domestic Bank Detail Drawer only (no standalone sidebar item)
      const legacyCurrencyItems = await this.sidebarItemModel.findAll({
        where: { route: '/accounts/currency-accounts' },
      });
      for (const legacyItem of legacyCurrencyItems) {
        if (legacyItem.is_active !== false) {
          legacyItem.is_active = false;
          await legacyItem.save();
          this.logger.log('Disabled standalone /accounts/currency-accounts sidebar item');
        }
      }

      const seq = this.sidebarItemModel.sequelize;
      const refreshedItem = await this.sidebarItemModel.findOne({
        where: { route: '/accounts/bank-management' },
      });
      if (seq && refreshedItem) {
        const clients = (await seq.query(`SELECT id FROM clients;`, {
          type: 'SELECT',
        })) as any[];

        for (const client of clients) {
          await seq
            .query(
              `INSERT INTO client_folder_access (client_id, folder_id, created_at)
               SELECT :clientId, :folderId, NOW()
               WHERE NOT EXISTS (
                 SELECT 1 FROM client_folder_access
                 WHERE client_id = :clientId AND folder_id = :folderId
               );`,
              {
                replacements: {
                  clientId: client.id,
                  folderId: accountsFolder.id,
                },
              },
            )
            .catch(() => {});

          await seq
            .query(
              `INSERT INTO client_item_access (client_id, item_id, created_at)
               SELECT :clientId, :itemId, NOW()
               WHERE NOT EXISTS (
                 SELECT 1 FROM client_item_access
                 WHERE client_id = :clientId AND item_id = :itemId
               );`,
              { replacements: { clientId: client.id, itemId: refreshedItem.id } },
            )
            .catch(() => {});
        }
      }
    } catch (err) {
      this.logger.error('Failed to sync Accounts sidebar items', err);
    }
  }
}
