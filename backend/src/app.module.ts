import { Module, OnApplicationShutdown } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AuditInterceptor } from './common/audit.interceptor';
import { AuthGuard } from './common/auth.guard';
import { AccountsController } from './controllers/accounts.controller';
import { AuditLogsController } from './controllers/audit-logs.controller';
import { AuthController } from './controllers/auth.controller';
import { BrandsController } from './controllers/brands.controller';
import { CategoriesController } from './controllers/categories.controller';
import { CustomersController } from './controllers/customers.controller';
import { DashboardController } from './controllers/dashboard.controller';
import { ExpenseCategoriesController } from './controllers/expense-categories.controller';
import { ExpensesController } from './controllers/expenses.controller';
import { HealthController } from './controllers/health.controller';
import { InventoryController } from './controllers/inventory.controller';
import { ProductsController } from './controllers/products.controller';
import { PurchasesController } from './controllers/purchases.controller';
import { ReportsController } from './controllers/reports.controller';
import { RolesController } from './controllers/roles.controller';
import { SalesController } from './controllers/sales.controller';
import { SettingsController } from './controllers/settings.controller';
import { ShiftsController } from './controllers/shifts.controller';
import { SuppliersController } from './controllers/suppliers.controller';
import { UploadsController, StoreLogoUploadsController } from './controllers/uploads.controller';
import { UsersController } from './controllers/users.controller';
import { UnitsController } from './controllers/units.controller';
import { getPool } from './domain/db';
import { prisma } from './domain/prisma';

@Module({
  controllers: [
    HealthController,
    AuthController,
    DashboardController,
    AccountsController,
    CategoriesController,
    BrandsController,
    UnitsController,
    ExpenseCategoriesController,
    ProductsController,
    InventoryController,
    CustomersController,
    SuppliersController,
    PurchasesController,
    SalesController,
    ShiftsController,
    ExpensesController,
    ReportsController,
    SettingsController,
    UsersController,
    RolesController,
    AuditLogsController,
    UploadsController,
    StoreLogoUploadsController,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: AuditInterceptor,
    },
  ],
})
export class AppModule implements OnApplicationShutdown {
  async onApplicationShutdown() {
    await prisma.$disconnect().catch(() => undefined);
    await getPool().end().catch(() => undefined);
  }
}
