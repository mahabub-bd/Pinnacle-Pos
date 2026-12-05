import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { SESSION_COOKIE_NAME } from './domain/auth';

export const SWAGGER_PATH = 'api/docs';

export function isSwaggerEnabled(): boolean {
  const raw = process.env.SWAGGER_ENABLED?.trim().toLowerCase();
  if (raw === 'false' || raw === '0' || raw === 'no') {
    return false;
  }
  return true;
}

export function createSwaggerDocument(app: NestExpressApplication) {
  const config = new DocumentBuilder()
    .setTitle('Pinnacle POS API')
    .setDescription(
      [
        'REST API and Double-Entry Accounting backend for **Pinnacle POS**.',
        '',
        '### Authentication',
        `Most endpoints require a valid session cookie (\`${SESSION_COOKIE_NAME}\`).`,
        'Call **POST `/api/auth/login`** first from Swagger UI — your browser will automatically store the HttpOnly session cookie and send it with subsequent **Try it out** requests.',
        '',
        '### Monetary Values',
        'All currency fields ending in `Minor` (e.g. `salePriceMinor`, `amountMinor`) are integers in minor units (paisa/cents, i.e., `100` = `1.00`).',
      ].join('\n'),
    )
    .setVersion('1.0.0')
    .addCookieAuth(
      SESSION_COOKIE_NAME,
      {
        type: 'apiKey',
        in: 'cookie',
        name: SESSION_COOKIE_NAME,
        description: `HttpOnly session cookie set by POST /api/auth/login (${SESSION_COOKIE_NAME})`,
      },
      SESSION_COOKIE_NAME,
    )
    .addTag('Health', 'Service and PostgreSQL connectivity checks')
    .addTag('Auth', 'Session login, logout, current user, and password management')
    .addTag('Dashboard', 'Executive KPI and sales overview')
    .addTag('Products', 'Product catalog and manual stock adjustments')
    .addTag('Categories', 'Product categories and subcategories')
    .addTag('Units', 'Units of measure for product quantities')
    .addTag('Inventory', 'Inventory overview, stock movements, and stocktakes')
    .addTag('Sales', 'POS checkout, receipts, due collection, and returns')
    .addTag('Customers', 'Customer directory and loyalty points')
    .addTag('Shifts', 'Cash register shift open/close and cash variance tracking')
    .addTag('Suppliers', 'Supplier directory and payable balances')
    .addTag('Purchases', 'Supplier purchases and payable settlements')
    .addTag('Expenses', 'Operating expense records')
    .addTag('Expense Categories', 'Expense category definitions and default GL accounts')
    .addTag('Accounts', 'Chart of accounts, funds transfers, opening balances, and journals')
    .addTag('Reports', 'Comprehensive sales, inventory, and financial reports')
    .addTag('Settings', 'Store branding, invoice prefix, tax, and loyalty configuration')
    .addTag('Users', 'Staff user accounts')
    .addTag('Roles', 'RBAC roles and permission sets')
    .addTag('Audit Logs', 'Immutable activity trail of user actions and security events')
    .addTag('Uploads', 'Product image uploads (AWS S3 or local fallback)')
    .build();

  return SwaggerModule.createDocument(app, config);
}

export function setupSwagger(app: NestExpressApplication): boolean {
  if (!isSwaggerEnabled()) {
    return false;
  }

  const document = createSwaggerDocument(app);

  SwaggerModule.setup(SWAGGER_PATH, app, document, {
    customSiteTitle: 'Pinnacle POS — API Docs',
    jsonDocumentUrl: `${SWAGGER_PATH}-json`,
    yamlDocumentUrl: `${SWAGGER_PATH}-yaml`,
    swaggerOptions: {
      persistAuthorization: true,
      docExpansion: 'list',
      filter: true,
      showRequestDuration: true,
      withCredentials: true,
    },
  });

  return true;
}
