import { config as loadEnv } from 'dotenv';
import { createHash, randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { hashPassword } from './password';
import { ALL_PERMISSION_KEYS, SYSTEM_ROLES, SYSTEM_ROLE_IDS } from './rbac';
import { ACCOUNT_IDS } from './types';

// Load env before any pool or Prisma client is created. Module-level imports
// (e.g. prisma.ts) run before main.ts reads .env.local, so they need it here.
loadEnv({ path: '.env.local' });
loadEnv();

export class AppError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'AppError';
    this.status = status;
  }
}

export function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

export function resolveDatabaseUrl(): string {
  if (process.env.POS_DATABASE_URL) return process.env.POS_DATABASE_URL;
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;

  const host = process.env.DATABASE_HOST || 'localhost';
  const port = process.env.DATABASE_PORT || '5432';
  const name = process.env.DATABASE_NAME || 'pinnacle_pos';
  const user = process.env.DATABASE_USER || 'postgres';
  const password = process.env.DATABASE_PASSWORD ?? 'postgres';
  const sslmode = process.env.DATABASE_SSL === 'true' ? 'require' : 'disable';

  return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${encodeURIComponent(name)}?sslmode=${sslmode}`;
}

declare global {
  // eslint-disable-next-line no-var
  var __pinnaclePosPool: Pool | undefined;
  // eslint-disable-next-line no-var
  var __pinnaclePosInitPromise: Promise<void> | undefined;
}

export function getPool(): Pool {
  if (!globalThis.__pinnaclePosPool) {
    const connectionString = resolveDatabaseUrl();
    const useSsl =
      process.env.DATABASE_SSL === 'true' ||
      /sslmode=(require|verify-ca|verify-full|no-verify)/i.test(connectionString);

    const pool = new Pool({
      connectionString,
      ssl: useSsl ? { rejectUnauthorized: false } : undefined,
      max: 10,
      idleTimeoutMillis: 30000,
    });

    // An idle client error (dropped/failed connection) is emitted on the pool
    // itself. Without a listener Node treats it as an uncaught exception and
    // kills the process, so log it and let the next query reconnect instead.
    pool.on('error', (err) => {
      console.error('[db] idle PostgreSQL client error:', err.message);
    });

    globalThis.__pinnaclePosPool = pool;
  }
  return globalThis.__pinnaclePosPool;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS store_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  store_name TEXT NOT NULL DEFAULT 'Pinnacle POS Mart',
  tagline TEXT NOT NULL DEFAULT 'Retail Point of Sale & Double-Entry Ledger',
  phone TEXT NOT NULL DEFAULT '+880 1711-852202',
  email TEXT NOT NULL DEFAULT 'pos@pinnaclemart.com',
  website TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT 'Level 4, House 27, Road 11, Banani, Dhaka 1213',
  vat_bin TEXT NOT NULL DEFAULT 'BIN-001482931-0102',
  currency_code TEXT NOT NULL DEFAULT 'BDT',
  currency_symbol TEXT NOT NULL DEFAULT '৳',
  default_tax_rate INTEGER NOT NULL DEFAULT 5 CHECK (default_tax_rate >= 0 AND default_tax_rate <= 100),
  invoice_prefix TEXT NOT NULL DEFAULT 'POS',
  return_policy_days INTEGER NOT NULL DEFAULT 7 CHECK (return_policy_days >= 0 AND return_policy_days <= 365),
  low_stock_alert_default INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_alert_default >= 0),
  require_open_shift BOOLEAN NOT NULL DEFAULT false,
  allow_negative_stock BOOLEAN NOT NULL DEFAULT false,
  fiscal_year_start_month INTEGER NOT NULL DEFAULT 7 CHECK (fiscal_year_start_month >= 1 AND fiscal_year_start_month <= 12),
  receipt_footer TEXT NOT NULL DEFAULT 'Thank you for shopping with us! Goods sold can be returned within 7 days with receipt.',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS website TEXT NOT NULL DEFAULT '';
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS logo_url TEXT NOT NULL DEFAULT '';
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS currency_code TEXT NOT NULL DEFAULT 'BDT';
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS currency_symbol TEXT NOT NULL DEFAULT '৳';
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS invoice_prefix TEXT NOT NULL DEFAULT 'POS';
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS return_policy_days INTEGER NOT NULL DEFAULT 7;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS low_stock_alert_default INTEGER NOT NULL DEFAULT 5;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS require_open_shift BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS allow_negative_stock BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS fiscal_year_start_month INTEGER NOT NULL DEFAULT 7;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS loyalty_enabled BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS loyalty_earn_spend_minor BIGINT NOT NULL DEFAULT 10000;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS loyalty_point_value_minor BIGINT NOT NULL DEFAULT 100;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS loyalty_min_redeem_points INTEGER NOT NULL DEFAULT 10;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE TABLE IF NOT EXISTS chart_accounts (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE')),
  active BOOLEAN NOT NULL DEFAULT true,
  is_system BOOLEAN NOT NULL DEFAULT false,
  is_payment_account BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_chart_accounts_type_active ON chart_accounts(type, active);
CREATE INDEX IF NOT EXISTS idx_chart_accounts_payment_active ON chart_accounts(is_payment_account, active);

CREATE TABLE IF NOT EXISTS journal_entries (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL CHECK (source_type IN (
    'SALE', 'SALE_RETURN', 'CUSTOMER_PAYMENT',
    'PURCHASE', 'SUPPLIER_PAYMENT', 'STOCK_ADJUSTMENT',
    'EXPENSE', 'SHIFT_VARIANCE', 'TRANSFER', 'OPENING_BALANCE', 'MANUAL'
  )),
  source_id TEXT NOT NULL,
  entry_date TIMESTAMPTZ NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(source_type, source_id)
);
CREATE INDEX IF NOT EXISTS idx_journal_entries_date ON journal_entries(entry_date);

CREATE TABLE IF NOT EXISTS journal_lines (
  id TEXT PRIMARY KEY,
  journal_entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES chart_accounts(id) ON DELETE RESTRICT,
  debit_minor BIGINT NOT NULL DEFAULT 0,
  credit_minor BIGINT NOT NULL DEFAULT 0,
  CHECK (debit_minor >= 0 AND credit_minor >= 0 AND NOT (debit_minor > 0 AND credit_minor > 0))
);
CREATE INDEX IF NOT EXISTS idx_journal_lines_entry ON journal_lines(journal_entry_id);
CREATE INDEX IF NOT EXISTS idx_journal_lines_account ON journal_lines(account_id);

CREATE TABLE IF NOT EXISTS product_categories (
  id TEXT PRIMARY KEY,
  parent_id TEXT REFERENCES product_categories(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  color TEXT NOT NULL DEFAULT '#0b6b3e',
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE product_categories ADD COLUMN IF NOT EXISTS parent_id TEXT REFERENCES product_categories(id) ON DELETE RESTRICT;
ALTER TABLE product_categories DROP CONSTRAINT IF EXISTS product_categories_name_key;
CREATE INDEX IF NOT EXISTS idx_product_categories_active_sort ON product_categories(active, sort_order);
CREATE INDEX IF NOT EXISTS idx_product_categories_parent ON product_categories(parent_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_categories_parent_name ON product_categories (COALESCE(parent_id, ''), LOWER(name));

CREATE TABLE IF NOT EXISTS brands (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  color TEXT NOT NULL DEFAULT '#0b6b3e',
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_brands_active_sort ON brands(active, sort_order);

CREATE TABLE IF NOT EXISTS units (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  abbreviation TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  color TEXT NOT NULL DEFAULT '#0b6b3e',
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_units_active_sort ON units(active, sort_order);

CREATE TABLE IF NOT EXISTS expense_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  default_account_id TEXT REFERENCES chart_accounts(id) ON DELETE SET NULL,
  color TEXT NOT NULL DEFAULT '#dc2626',
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_expense_categories_active_sort ON expense_categories(active, sort_order);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  barcode TEXT UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  subcategory TEXT,
  image_url TEXT,
  unit TEXT NOT NULL DEFAULT 'pcs',
  cost_price_minor BIGINT NOT NULL DEFAULT 0 CHECK (cost_price_minor >= 0),
  sale_price_minor BIGINT NOT NULL DEFAULT 0 CHECK (sale_price_minor >= 0),
  tax_rate INTEGER NOT NULL DEFAULT 0 CHECK (tax_rate >= 0 AND tax_rate <= 100),
  stock_qty INTEGER NOT NULL DEFAULT 0,
  low_stock_threshold INTEGER NOT NULL DEFAULT 5,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE products ADD COLUMN IF NOT EXISTS subcategory TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS brand_id TEXT REFERENCES brands(id) ON DELETE SET NULL;
ALTER TABLE products ADD COLUMN IF NOT EXISTS unit_id TEXT REFERENCES units(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_products_active_cat ON products(active, category);
CREATE INDEX IF NOT EXISTS idx_products_cat_subcat ON products(category, subcategory);
CREATE INDEX IF NOT EXISTS idx_products_brand ON products(brand_id);
CREATE INDEX IF NOT EXISTS idx_products_unit ON products(unit_id);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  address TEXT,
  notes TEXT,
  reward_points INTEGER NOT NULL DEFAULT 0,
  lifetime_earned_points INTEGER NOT NULL DEFAULT 0,
  lifetime_redeemed_points INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS reward_points INTEGER NOT NULL DEFAULT 0;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS lifetime_earned_points INTEGER NOT NULL DEFAULT 0;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS lifetime_redeemed_points INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS suppliers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  contact_name TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  notes TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS register_shifts (
  id TEXT PRIMARY KEY,
  shift_no TEXT NOT NULL UNIQUE,
  cashier_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
  opening_float_minor BIGINT NOT NULL DEFAULT 0 CHECK (opening_float_minor >= 0),
  expected_cash_minor BIGINT NOT NULL DEFAULT 0,
  counted_cash_minor BIGINT,
  variance_minor BIGINT,
  notes TEXT,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_register_shifts_status ON register_shifts(status, opened_at);

CREATE TABLE IF NOT EXISTS sales (
  id TEXT PRIMARY KEY,
  receipt_no TEXT NOT NULL UNIQUE,
  shift_id TEXT REFERENCES register_shifts(id) ON DELETE SET NULL,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',
  status TEXT NOT NULL CHECK (status IN ('PAID', 'PARTIALLY_PAID', 'DUE', 'REFUNDED', 'PARTIALLY_REFUNDED')),
  subtotal_minor BIGINT NOT NULL DEFAULT 0,
  discount_minor BIGINT NOT NULL DEFAULT 0,
  tax_rate INTEGER NOT NULL DEFAULT 0,
  tax_minor BIGINT NOT NULL DEFAULT 0,
  total_minor BIGINT NOT NULL DEFAULT 0,
  paid_minor BIGINT NOT NULL DEFAULT 0,
  due_minor BIGINT NOT NULL DEFAULT 0,
  refunded_minor BIGINT NOT NULL DEFAULT 0,
  cost_minor BIGINT NOT NULL DEFAULT 0,
  revenue_account_id TEXT NOT NULL DEFAULT 'account_4000' REFERENCES chart_accounts(id) ON DELETE RESTRICT,
  discount_account_id TEXT NOT NULL DEFAULT 'account_4090' REFERENCES chart_accounts(id) ON DELETE RESTRICT,
  points_earned INTEGER NOT NULL DEFAULT 0,
  points_redeemed INTEGER NOT NULL DEFAULT 0,
  points_discount_minor BIGINT NOT NULL DEFAULT 0,
  notes TEXT,
  sold_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE sales ADD COLUMN IF NOT EXISTS points_earned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS points_redeemed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS points_discount_minor BIGINT NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_sales_sold_at ON sales(sold_at);
CREATE INDEX IF NOT EXISTS idx_sales_customer ON sales(customer_id);
CREATE INDEX IF NOT EXISTS idx_sales_shift ON sales(shift_id);

CREATE TABLE IF NOT EXISTS sale_items (
  id TEXT PRIMARY KEY,
  sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name TEXT NOT NULL,
  sku TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  returned_qty INTEGER NOT NULL DEFAULT 0 CHECK (returned_qty >= 0 AND returned_qty <= quantity),
  unit_price_minor BIGINT NOT NULL CHECK (unit_price_minor >= 0),
  cost_price_minor BIGINT NOT NULL CHECK (cost_price_minor >= 0),
  line_discount_minor BIGINT NOT NULL DEFAULT 0 CHECK (line_discount_minor >= 0),
  line_total_minor BIGINT NOT NULL CHECK (line_total_minor >= 0)
);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON sale_items(sale_id);

CREATE TABLE IF NOT EXISTS sale_payments (
  id TEXT PRIMARY KEY,
  sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  shift_id TEXT REFERENCES register_shifts(id) ON DELETE SET NULL,
  method TEXT NOT NULL CHECK (method IN ('CASH', 'BANK_TRANSFER', 'CARD', 'MOBILE_WALLET', 'OTHER')),
  payment_account_id TEXT NOT NULL REFERENCES chart_accounts(id) ON DELETE RESTRICT,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  tendered_minor BIGINT NOT NULL DEFAULT 0,
  change_minor BIGINT NOT NULL DEFAULT 0,
  reference TEXT,
  is_due_collection BOOLEAN NOT NULL DEFAULT false,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sale_payments_sale ON sale_payments(sale_id);
CREATE INDEX IF NOT EXISTS idx_sale_payments_shift ON sale_payments(shift_id);
-- Widen the payment-method CHECK constraints for QR_PAYMENT. CREATE TABLE IF NOT EXISTS
-- does not update existing tables, so drop and re-add them on every boot (idempotent).
ALTER TABLE sale_payments DROP CONSTRAINT IF EXISTS sale_payments_method_check;
ALTER TABLE sale_payments ADD CONSTRAINT sale_payments_method_check
  CHECK (method IN ('CASH', 'BANK_TRANSFER', 'CARD', 'MOBILE_WALLET', 'QR_PAYMENT', 'OTHER'));
ALTER TABLE sale_returns DROP CONSTRAINT IF EXISTS sale_returns_refund_method_check;
ALTER TABLE sale_returns ADD CONSTRAINT sale_returns_refund_method_check
  CHECK (refund_method IN ('CASH', 'BANK_TRANSFER', 'CARD', 'MOBILE_WALLET', 'QR_PAYMENT', 'OTHER', 'AR_CREDIT'));

CREATE TABLE IF NOT EXISTS sale_returns (
  id TEXT PRIMARY KEY,
  return_no TEXT NOT NULL UNIQUE,
  sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  shift_id TEXT REFERENCES register_shifts(id) ON DELETE SET NULL,
  refund_method TEXT NOT NULL CHECK (refund_method IN ('CASH', 'BANK_TRANSFER', 'CARD', 'MOBILE_WALLET', 'OTHER', 'AR_CREDIT')),
  refund_account_id TEXT NOT NULL REFERENCES chart_accounts(id) ON DELETE RESTRICT,
  subtotal_minor BIGINT NOT NULL DEFAULT 0,
  tax_minor BIGINT NOT NULL DEFAULT 0,
  total_refund_minor BIGINT NOT NULL DEFAULT 0,
  cost_restored_minor BIGINT NOT NULL DEFAULT 0,
  reason TEXT,
  returned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sale_returns_sale ON sale_returns(sale_id);

CREATE TABLE IF NOT EXISTS purchases (
  id TEXT PRIMARY KEY,
  reference_no TEXT NOT NULL UNIQUE,
  supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
  supplier_name TEXT NOT NULL DEFAULT 'Direct Supplier',
  status TEXT NOT NULL CHECK (status IN ('PAID', 'PARTIALLY_PAID', 'DUE')),
  total_minor BIGINT NOT NULL DEFAULT 0,
  paid_minor BIGINT NOT NULL DEFAULT 0,
  due_minor BIGINT NOT NULL DEFAULT 0,
  payment_account_id TEXT REFERENCES chart_accounts(id) ON DELETE RESTRICT,
  notes TEXT,
  purchased_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_purchases_date ON purchases(purchased_at);

CREATE TABLE IF NOT EXISTS purchase_items (
  id TEXT PRIMARY KEY,
  purchase_id TEXT NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name TEXT NOT NULL,
  sku TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_cost_minor BIGINT NOT NULL CHECK (unit_cost_minor >= 0),
  line_total_minor BIGINT NOT NULL CHECK (line_total_minor >= 0)
);
CREATE INDEX IF NOT EXISTS idx_purchase_items_purchase ON purchase_items(purchase_id);

CREATE TABLE IF NOT EXISTS supplier_payments (
  id TEXT PRIMARY KEY,
  supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
  purchase_id TEXT REFERENCES purchases(id) ON DELETE SET NULL,
  payment_account_id TEXT NOT NULL REFERENCES chart_accounts(id) ON DELETE RESTRICT,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  reference TEXT,
  note TEXT,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stock_adjustments (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  qty_delta INTEGER NOT NULL CHECK (qty_delta != 0),
  unit_cost_minor BIGINT NOT NULL CHECK (unit_cost_minor >= 0),
  value_minor BIGINT NOT NULL CHECK (value_minor >= 0),
  reason TEXT NOT NULL,
  adjusted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stocktakes (
  id TEXT PRIMARY KEY,
  stocktake_no TEXT NOT NULL UNIQUE,
  category_scope TEXT NOT NULL DEFAULT 'ALL',
  conducted_by TEXT NOT NULL,
  items_counted INTEGER NOT NULL DEFAULT 0,
  variance_items INTEGER NOT NULL DEFAULT 0,
  net_qty_variance INTEGER NOT NULL DEFAULT 0,
  net_value_variance_minor BIGINT NOT NULL DEFAULT 0,
  notes TEXT,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_stocktakes_completed ON stocktakes(completed_at);

CREATE TABLE IF NOT EXISTS stocktake_items (
  id TEXT PRIMARY KEY,
  stocktake_id TEXT NOT NULL REFERENCES stocktakes(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  sku TEXT NOT NULL,
  product_name TEXT NOT NULL,
  expected_qty INTEGER NOT NULL,
  counted_qty INTEGER NOT NULL,
  variance_qty INTEGER NOT NULL,
  unit_cost_minor BIGINT NOT NULL DEFAULT 0,
  variance_value_minor BIGINT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_stocktake_items_stocktake ON stocktake_items(stocktake_id);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL DEFAULT 'OTHER',
  description TEXT NOT NULL,
  vendor_name TEXT,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  expense_account_id TEXT NOT NULL REFERENCES chart_accounts(id) ON DELETE RESTRICT,
  payment_account_id TEXT NOT NULL REFERENCES chart_accounts(id) ON DELETE RESTRICT,
  shift_id TEXT REFERENCES register_shifts(id) ON DELETE SET NULL,
  spent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_expenses_spent_at ON expenses(spent_at);

CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_system BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  email TEXT UNIQUE,
  phone TEXT,
  password_hash TEXT NOT NULL,
  role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  active BOOLEAN NOT NULL DEFAULT true,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role_id);
CREATE INDEX IF NOT EXISTS idx_users_active ON users(active);

CREATE TABLE IF NOT EXISTS user_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expires ON user_sessions(expires_at);

CREATE TABLE IF NOT EXISTS reward_point_transactions (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  sale_id TEXT REFERENCES sales(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('EARN', 'REDEEM', 'RETURN_REVERSAL', 'ADJUSTMENT')),
  points_delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  value_minor BIGINT NOT NULL DEFAULT 0,
  note TEXT NOT NULL,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reward_tx_customer ON reward_point_transactions(customer_id, created_at);
CREATE INDEX IF NOT EXISTS idx_reward_tx_sale ON reward_point_transactions(sale_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  actor_username TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  module TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  entity_label TEXT,
  summary TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'SUCCESS' CHECK (status IN ('SUCCESS', 'FAILURE')),
  method TEXT,
  path TEXT,
  ip_address TEXT,
  user_agent TEXT,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_module_created ON audit_logs(module, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created ON audit_logs(actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);
`;

const SYSTEM_ACCOUNTS: Array<{
  id: string;
  code: string;
  name: string;
  type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
  isPaymentAccount: boolean;
}> = [
    { id: ACCOUNT_IDS.CASH, code: '1000', name: 'Cash on Hand', type: 'ASSET', isPaymentAccount: true },
    { id: ACCOUNT_IDS.BANK, code: '1010', name: 'Bank Account', type: 'ASSET', isPaymentAccount: true },
    { id: ACCOUNT_IDS.CARD, code: '1020', name: 'Card Clearing', type: 'ASSET', isPaymentAccount: true },
    { id: ACCOUNT_IDS.MOBILE_WALLET, code: '1030', name: 'Mobile Wallet (MFS)', type: 'ASSET', isPaymentAccount: true },
    { id: ACCOUNT_IDS.OTHER_PAYMENT, code: '1040', name: 'Other Payment Clearing', type: 'ASSET', isPaymentAccount: true },
    { id: ACCOUNT_IDS.QR_PAYMENT, code: '1050', name: 'QR Payment Clearing', type: 'ASSET', isPaymentAccount: true },
    { id: ACCOUNT_IDS.ACCOUNTS_RECEIVABLE, code: '1100', name: 'Accounts Receivable', type: 'ASSET', isPaymentAccount: false },
    { id: ACCOUNT_IDS.INVENTORY, code: '1200', name: 'Merchandise Inventory', type: 'ASSET', isPaymentAccount: false },
    { id: ACCOUNT_IDS.ACCOUNTS_PAYABLE, code: '2000', name: 'Accounts Payable', type: 'LIABILITY', isPaymentAccount: false },
    { id: ACCOUNT_IDS.VAT_PAYABLE, code: '2200', name: 'VAT Payable', type: 'LIABILITY', isPaymentAccount: false },
    { id: ACCOUNT_IDS.OWNER_EQUITY, code: '3000', name: 'Owner Equity', type: 'EQUITY', isPaymentAccount: false },
    { id: ACCOUNT_IDS.SALES_REVENUE, code: '4000', name: 'Sales Revenue', type: 'REVENUE', isPaymentAccount: false },
    { id: ACCOUNT_IDS.SALES_RETURNS, code: '4080', name: 'Sales Returns & Allowances', type: 'REVENUE', isPaymentAccount: false },
    { id: ACCOUNT_IDS.SALES_DISCOUNTS, code: '4090', name: 'Sales Discounts', type: 'REVENUE', isPaymentAccount: false },
    { id: ACCOUNT_IDS.SALARY_EXPENSE, code: '5000', name: 'Salary Expense', type: 'EXPENSE', isPaymentAccount: false },
    { id: ACCOUNT_IDS.SOFTWARE_EXPENSE, code: '5010', name: 'Software Expense', type: 'EXPENSE', isPaymentAccount: false },
    { id: ACCOUNT_IDS.MARKETING_EXPENSE, code: '5020', name: 'Marketing Expense', type: 'EXPENSE', isPaymentAccount: false },
    { id: ACCOUNT_IDS.UTILITIES_EXPENSE, code: '5030', name: 'Utilities & Infrastructure', type: 'EXPENSE', isPaymentAccount: false },
    { id: ACCOUNT_IDS.RENT_OFFICE_EXPENSE, code: '5040', name: 'Store Rent & Office', type: 'EXPENSE', isPaymentAccount: false },
    { id: ACCOUNT_IDS.DELIVERY_EXPENSE, code: '5050', name: 'Delivery & Transport', type: 'EXPENSE', isPaymentAccount: false },
    { id: ACCOUNT_IDS.OTHER_EXPENSE, code: '5060', name: 'Other Expense', type: 'EXPENSE', isPaymentAccount: false },
    { id: ACCOUNT_IDS.COGS, code: '5100', name: 'Cost of Goods Sold', type: 'EXPENSE', isPaymentAccount: false },
    { id: ACCOUNT_IDS.STOCK_ADJUSTMENT, code: '5120', name: 'Inventory Shrinkage & Adjustment', type: 'EXPENSE', isPaymentAccount: false },
    { id: ACCOUNT_IDS.CASH_OVER_SHORT, code: '5130', name: 'Cash Over / Short', type: 'EXPENSE', isPaymentAccount: false },
  ];

async function initAndSeed(pool: Pool): Promise<void> {
  const client = await pool.connect();
  // A checked-out client emits 'error' on dropped connections. Without a listener Node
  // treats it as an uncaught exception and exits. Log it; the failed query rejects
  // and the transaction is rolled back below.
  client.on('error', (err) => {
    console.error('[db] bootstrap PostgreSQL client error:', err.message);
  });
  try {
    await client.query('BEGIN');
    // Advisory lock prevents concurrent Next.js workers from racing on initial bootstrap
    await client.query('SELECT pg_advisory_xact_lock(94827163)');
    await client.query(SCHEMA_SQL);

    const now = new Date().toISOString();
    await client.query(`INSERT INTO store_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING`);

    for (const acc of SYSTEM_ACCOUNTS) {
      await client.query(
        `INSERT INTO chart_accounts
          (id, code, name, type, active, is_system, is_payment_account, created_at, updated_at)
         VALUES ($1, $2, $3, $4, true, true, $5, $6, $6)
         ON CONFLICT (id) DO NOTHING`,
        [acc.id, acc.code, acc.name, acc.type, acc.isPaymentAccount, now],
      );
    }

    // Seed default RBAC roles
    for (const role of SYSTEM_ROLES) {
      await client.query(
        `INSERT INTO roles
          (id, code, name, description, permissions, is_system, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, true, $6, $6)
         ON CONFLICT (id) DO NOTHING`,
        [role.id, role.code, role.name, role.description, JSON.stringify(role.permissions), now],
      );
    }

    // Ensure Administrator role always retains all latest permission keys
    await client.query(
      `UPDATE roles SET permissions = $1::jsonb, updated_at = $2 WHERE id = $3`,
      [JSON.stringify(ALL_PERMISSION_KEYS), now, SYSTEM_ROLE_IDS.ADMIN],
    );

    // Seed default staff users if none exist yet
    const { rows: userCountRows } = await client.query<{ count: string }>(
      `SELECT COUNT(*)::TEXT AS count FROM users`,
    );
    if (Number(userCountRows[0]?.count ?? 0) === 0) {
      const seedUsers = [
        {
          id: 'usr_admin',
          fullName: 'Mahabub Alam',
          username: 'admin',
          email: 'admin@pinnaclemart.com',
          phone: '+880 1711-000100',
          password: 'admin123',
          roleId: SYSTEM_ROLE_IDS.ADMIN,
        },
        {
          id: 'usr_manager',
          fullName: 'Nusrat Jahan',
          username: 'manager',
          email: 'manager@pinnaclemart.com',
          phone: '+880 1711-000101',
          password: 'manager123',
          roleId: SYSTEM_ROLE_IDS.MANAGER,
        },
        {
          id: 'usr_cashier_1',
          fullName: 'Farhana Rahman',
          username: 'farhana',
          email: 'farhana@pinnaclemart.com',
          phone: '+880 1711-000102',
          password: 'cashier123',
          roleId: SYSTEM_ROLE_IDS.CASHIER,
        },
        {
          id: 'usr_cashier_2',
          fullName: 'Arif Hossain',
          username: 'arif',
          email: 'arif@pinnaclemart.com',
          phone: '+880 1711-000103',
          password: 'cashier123',
          roleId: SYSTEM_ROLE_IDS.CASHIER,
        },
        {
          id: 'usr_accountant',
          fullName: 'Tanvir Chowdhury',
          username: 'accountant',
          email: 'accounts@pinnaclemart.com',
          phone: '+880 1711-000104',
          password: 'account123',
          roleId: SYSTEM_ROLE_IDS.ACCOUNTANT,
        },
      ];
      for (const u of seedUsers) {
        await client.query(
          `INSERT INTO users
            (id, full_name, username, email, phone, password_hash, role_id, active, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, true, $8, $8)
           ON CONFLICT (username) DO NOTHING`,
          [u.id, u.fullName, u.username, u.email, u.phone, hashPassword(u.password), u.roleId, now],
        );
      }
    }

    // Seed default product categories and sub-categories, and backfill existing product categories
    const defaultCategories = [
      { id: 'cat_electronics', name: 'Electronics', slug: 'electronics', description: 'Chargers, peripherals, cables, and computer hardware', color: '#0b6b3e', sortOrder: 1 },
      { id: 'cat_accessories', name: 'Accessories', slug: 'accessories', description: 'Laptop stands, desk mats, sleeves, and workspace gear', color: '#1d4ed8', sortOrder: 2 },
      { id: 'cat_pantry', name: 'Pantry', slug: 'pantry', description: 'Coffee, tea, snacks, and packaged pantry goods', color: '#b45309', sortOrder: 3 },
      { id: 'cat_stationery', name: 'Stationery', slug: 'stationery', description: 'Notebooks, pens, paper rolls, and office supplies', color: '#7c3aed', sortOrder: 4 },
      { id: 'cat_general', name: 'General', slug: 'general', description: 'General retail merchandise', color: '#475569', sortOrder: 99 },
    ];
    for (const c of defaultCategories) {
      const existingRoot = await client.query<{ id: string }>(
        `SELECT id FROM product_categories WHERE id = $1 OR (parent_id IS NULL AND LOWER(name) = LOWER($2)) LIMIT 1`,
        [c.id, c.name],
      );
      if (existingRoot.rows.length === 0) {
        await client.query(
          `INSERT INTO product_categories (id, parent_id, name, slug, description, color, active, sort_order, created_at, updated_at)
           VALUES ($1, NULL, $2, $3, $4, $5, true, $6, $7, $7)
           ON CONFLICT (id) DO NOTHING`,
          [c.id, c.name, c.slug, c.description, c.color, c.sortOrder, now],
        );
      }
    }

    const defaultSubcategories = [
      { id: 'cat_sub_chargers', parentId: 'cat_electronics', name: 'Chargers & Cables', slug: 'electronics-chargers-cables', description: 'Fast chargers, hubs, and braided cables', color: '#0b6b3e', sortOrder: 1 },
      { id: 'cat_sub_peripherals', parentId: 'cat_electronics', name: 'Input & Peripherals', slug: 'electronics-input-peripherals', description: 'Keyboards, mice, and wireless peripherals', color: '#0b6b3e', sortOrder: 2 },
      { id: 'cat_sub_stands', parentId: 'cat_accessories', name: 'Desk & Stands', slug: 'accessories-desk-stands', description: 'Laptop stands, desk mats, and ergonomics', color: '#1d4ed8', sortOrder: 1 },
      { id: 'cat_sub_bags', parentId: 'cat_accessories', name: 'Bags & Sleeves', slug: 'accessories-bags-sleeves', description: 'Laptop sleeves and protective cases', color: '#1d4ed8', sortOrder: 2 },
      { id: 'cat_sub_beverages', parentId: 'cat_pantry', name: 'Coffee & Tea', slug: 'pantry-coffee-tea', description: 'Single-origin coffee and loose leaf tea', color: '#b45309', sortOrder: 1 },
      { id: 'cat_sub_snacks', parentId: 'cat_pantry', name: 'Snacks & Confectionery', slug: 'pantry-snacks', description: 'Dark chocolate and packaged treats', color: '#b45309', sortOrder: 2 },
      { id: 'cat_sub_paper', parentId: 'cat_stationery', name: 'Notebooks & Paper', slug: 'stationery-notebooks-paper', description: 'Notebooks and POS thermal rolls', color: '#7c3aed', sortOrder: 1 },
      { id: 'cat_sub_writing', parentId: 'cat_stationery', name: 'Pens & Writing', slug: 'stationery-pens-writing', description: 'Gel pens and markers', color: '#7c3aed', sortOrder: 2 },
    ];
    for (const sc of defaultSubcategories) {
      const parentExists = await client.query<{ id: string }>(
        `SELECT id FROM product_categories WHERE id = $1 LIMIT 1`,
        [sc.parentId],
      );
      if (parentExists.rows.length > 0) {
        const existingSub = await client.query<{ id: string }>(
          `SELECT id FROM product_categories WHERE id = $1 OR (parent_id = $2 AND LOWER(name) = LOWER($3)) LIMIT 1`,
          [sc.id, sc.parentId, sc.name],
        );
        if (existingSub.rows.length === 0) {
          await client.query(
            `INSERT INTO product_categories (id, parent_id, name, slug, description, color, active, sort_order, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, true, $7, $8, $8)
             ON CONFLICT (id) DO NOTHING`,
            [sc.id, sc.parentId, sc.name, sc.slug, sc.description, sc.color, sc.sortOrder, now],
          );
        }
      }
    }

    const { rows: existingCats } = await client.query<{ category: string }>(
      `SELECT DISTINCT category FROM products WHERE category IS NOT NULL AND TRIM(category) != ''`,
    );
    for (const row of existingCats) {
      const catName = row.category.trim();
      const existingRoot = await client.query<{ id: string }>(
        `SELECT id FROM product_categories WHERE parent_id IS NULL AND LOWER(name) = LOWER($1) LIMIT 1`,
        [catName],
      );
      if (existingRoot.rows.length === 0) {
        const baseSlug = catName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'category';
        await client.query(
          `INSERT INTO product_categories (id, parent_id, name, slug, color, active, sort_order, created_at, updated_at)
           VALUES ($1, NULL, $2, $3, '#0b6b3e', true, 50, $4, $4)
           ON CONFLICT (id) DO NOTHING`,
          [newId('cat'), catName, `${baseSlug}-${randomUUID().slice(0, 4)}`, now],
        );
      }
    }

    const seedProductSubcategories: Array<[string, string]> = [
      ['prod_01', 'Chargers & Cables'],
      ['prod_02', 'Input & Peripherals'],
      ['prod_03', 'Input & Peripherals'],
      ['prod_04', 'Chargers & Cables'],
      ['prod_05', 'Chargers & Cables'],
      ['prod_06', 'Desk & Stands'],
      ['prod_07', 'Desk & Stands'],
      ['prod_08', 'Bags & Sleeves'],
      ['prod_09', 'Coffee & Tea'],
      ['prod_10', 'Coffee & Tea'],
      ['prod_11', 'Snacks & Confectionery'],
      ['prod_12', 'Notebooks & Paper'],
      ['prod_13', 'Pens & Writing'],
      ['prod_14', 'Notebooks & Paper'],
    ];
    for (const [prodId, subcat] of seedProductSubcategories) {
      await client.query(
        `UPDATE products SET subcategory = $2 WHERE id = $1 AND subcategory IS NULL`,
        [prodId, subcat],
      );
    }

    // Seed default brands (names align with the seeded suppliers/demo catalog)
    const defaultBrands = [
      { id: 'brand_techzone', name: 'TechZone', slug: 'techzone', description: 'Chargers, cables, peripherals, and workspace accessories', color: '#1d4ed8', sortOrder: 1 },
      { id: 'brand_sylhetroast', name: 'Sylhet Roast', slug: 'sylhet-roast', description: 'Single-origin coffee, tea, and pantry goods', color: '#b45309', sortOrder: 2 },
      { id: 'brand_paperline', name: 'Paperline', slug: 'paperline', description: 'Notebooks, writing instruments, and thermal paper', color: '#7c3aed', sortOrder: 3 },
    ];
    for (const b of defaultBrands) {
      await client.query(
        `INSERT INTO brands (id, name, slug, description, color, active, sort_order, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, true, $6, $7, $7)
         ON CONFLICT (id) DO NOTHING`,
        [b.id, b.name, b.slug, b.description, b.color, b.sortOrder, now],
      );
    }

    const seedProductBrands: Array<[string, string]> = [
      ['prod_01', 'brand_techzone'],
      ['prod_02', 'brand_techzone'],
      ['prod_03', 'brand_techzone'],
      ['prod_04', 'brand_techzone'],
      ['prod_05', 'brand_techzone'],
      ['prod_06', 'brand_techzone'],
      ['prod_07', 'brand_techzone'],
      ['prod_08', 'brand_techzone'],
      ['prod_09', 'brand_sylhetroast'],
      ['prod_10', 'brand_sylhetroast'],
      ['prod_11', 'brand_sylhetroast'],
      ['prod_12', 'brand_paperline'],
      ['prod_13', 'brand_paperline'],
      ['prod_14', 'brand_paperline'],
    ];
    // Brand assignment for the demo catalog. Called before the "products already
    // exist" early return (so an established database gets backfilled), and again
    // after the seed products are inserted (so a brand-new database does too).
    // The `brand_id IS NULL` guard keeps repeat runs from overwriting user edits.
    const backfillSeedProductBrands = async () => {
      for (const [prodId, brandId] of seedProductBrands) {
        await client.query(
          `UPDATE products SET brand_id = $2 WHERE id = $1 AND brand_id IS NULL`,
          [prodId, brandId],
        );
      }
    };
    await backfillSeedProductBrands();

    // Seed default units of measure (abbreviations align with the demo catalog)
    const defaultUnits = [
      { id: 'unit_pcs', name: 'Pieces', abbreviation: 'pcs', slug: 'pieces', description: 'Individual countable items', color: '#0b6b3e', sortOrder: 1 },
      { id: 'unit_pack', name: 'Pack', abbreviation: 'pack', slug: 'pack', description: 'Multi-item retail pack or bundle', color: '#1d4ed8', sortOrder: 2 },
      { id: 'unit_box', name: 'Box', abbreviation: 'box', slug: 'box', description: 'Carton or boxed quantity', color: '#b45309', sortOrder: 3 },
      { id: 'unit_tin', name: 'Tin', abbreviation: 'tin', slug: 'tin', description: 'Sealed tin or can', color: '#7c3aed', sortOrder: 4 },
      { id: 'unit_bar', name: 'Bar', abbreviation: 'bar', slug: 'bar', description: 'Single bar or block item', color: '#be123c', sortOrder: 5 },
      { id: 'unit_kg', name: 'Kilogram', abbreviation: 'kg', slug: 'kilogram', description: 'Weight measured in kilograms', color: '#0f766e', sortOrder: 6 },
      { id: 'unit_ltr', name: 'Litre', abbreviation: 'ltr', slug: 'litre', description: 'Volume measured in litres', color: '#0891b2', sortOrder: 7 },
      { id: 'unit_dozen', name: 'Dozen', abbreviation: 'dozen', slug: 'dozen', description: 'Twelve of an item', color: '#475569', sortOrder: 8 },
    ];
    for (const u of defaultUnits) {
      await client.query(
        `INSERT INTO units (id, name, abbreviation, slug, description, color, active, sort_order, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, true, $7, $8, $8)
         ON CONFLICT (id) DO NOTHING`,
        [u.id, u.name, u.abbreviation, u.slug, u.description, u.color, u.sortOrder, now],
      );
    }

    // Links each product's free-text `unit` to a matching unit row. Text matching no
    // unit becomes one, so the whole catalog ends up linked. Called before the
    // "products already exist" early return (so an established database gets
    // backfilled) and again after the seed products are inserted (so a brand-new
    // database does too). The `unit_id IS NULL` guard keeps repeat runs from
    // overwriting user edits.
    const backfillSeedProductUnits = async () => {
      const { rows: unlinkedUnits } = await client.query<{ unit: string }>(
        `SELECT DISTINCT BTRIM(unit) AS unit FROM products
         WHERE unit_id IS NULL AND unit IS NOT NULL AND BTRIM(unit) <> ''`,
      );
      for (const row of unlinkedUnits) {
        const abbreviation = row.unit;
        const id = `unit_${createHash('md5').update(abbreviation.toLowerCase()).digest('hex').slice(0, 12)}`;
        const slug =
          abbreviation
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '') || `unit-${id.slice(5, 13)}`;
        await client.query(
          `INSERT INTO units (id, name, abbreviation, slug, description, color, active, sort_order, created_at, updated_at)
           VALUES ($1, $2, $3, $4, NULL, '#0b6b3e', true, 100, $5, $5)
           ON CONFLICT DO NOTHING`,
          [id, abbreviation, abbreviation, slug, now],
        );
      }
      await client.query(
        `UPDATE products p SET unit_id = u.id FROM units u
         WHERE p.unit_id IS NULL AND LOWER(BTRIM(p.unit)) = LOWER(u.abbreviation)`,
      );
    };
    await backfillSeedProductUnits();

    // Seed default expense categories
    const defaultExpenseCategories = [
      { id: 'expcat_salary', name: 'Payroll & Salaries', slug: 'payroll-salaries', description: 'Staff wages, overtime, and monthly payroll', accountId: ACCOUNT_IDS.SALARY_EXPENSE, color: '#2563eb', sortOrder: 1 },
      { id: 'expcat_software', name: 'Software & SaaS', slug: 'software-saas', description: 'Cloud hosting, POS subscriptions, and licenses', accountId: ACCOUNT_IDS.SOFTWARE_EXPENSE, color: '#7c3aed', sortOrder: 2 },
      { id: 'expcat_marketing', name: 'Marketing & Ads', slug: 'marketing-ads', description: 'Promotions, social ads, and print flyers', accountId: ACCOUNT_IDS.MARKETING_EXPENSE, color: '#db2777', sortOrder: 3 },
      { id: 'expcat_utilities', name: 'Utilities & Internet', slug: 'utilities-internet', description: 'Electricity, water, fiber internet, and phone bills', accountId: ACCOUNT_IDS.UTILITIES_EXPENSE, color: '#0891b2', sortOrder: 4 },
      { id: 'expcat_rent', name: 'Store Rent & Office', slug: 'store-rent-office', description: 'Outlet rent, maintenance, and office overhead', accountId: ACCOUNT_IDS.RENT_OFFICE_EXPENSE, color: '#dc2626', sortOrder: 5 },
      { id: 'expcat_delivery', name: 'Delivery & Packaging', slug: 'delivery-packaging', description: 'Courier fees, bags, boxes, and shipping supplies', accountId: ACCOUNT_IDS.DELIVERY_EXPENSE, color: '#d97706', sortOrder: 6 },
      { id: 'expcat_other', name: 'General Operating', slug: 'general-operating', description: 'Miscellaneous store operating expenses', accountId: ACCOUNT_IDS.OTHER_EXPENSE, color: '#475569', sortOrder: 99 },
    ];
    for (const ec of defaultExpenseCategories) {
      await client.query(
        `INSERT INTO expense_categories (id, name, slug, description, default_account_id, color, active, sort_order, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, true, $7, $8, $8)
         ON CONFLICT (id) DO NOTHING`,
        [ec.id, ec.name, ec.slug, ec.description, ec.accountId, ec.color, ec.sortOrder, now],
      );
    }
    await client.query(
      `UPDATE expenses SET category = 'Store Rent & Office' WHERE id = 'exp_seed_001' AND category = 'OFFICE'`,
    );

    const { rows: countRows } = await client.query<{ count: string }>(
      `SELECT COUNT(*)::TEXT AS count FROM products`,
    );
    if (Number(countRows[0]?.count ?? 0) > 0) {
      await client.query('COMMIT');
      return;
    }

    const daysAgoIso = (days: number, hour = 10) => {
      const d = new Date();
      d.setDate(d.getDate() - days);
      d.setHours(hour, 15, 0, 0);
      return d.toISOString();
    };

    // 1. Seed Suppliers
    const suppliers = [
      { id: 'sup_techzone', name: 'TechZone Distributors', contact: 'Kamrul Islam', phone: '+880 1711-334455', email: 'orders@techzonebd.com', address: 'Multiplan Center, Elephant Road, Dhaka' },
      { id: 'sup_freshbrew', name: 'Sylhet Roast & Pantry', contact: 'Nadia Karim', phone: '+880 1812-667788', email: 'supply@sylhetroast.com', address: 'Tejgaon Industrial Area, Dhaka' },
      { id: 'sup_paperline', name: 'Paperline Stationery Co.', contact: 'Mahmudul Hasan', phone: '+880 1911-998877', email: 'sales@paperline.bd', address: 'Nawabpur Road, Dhaka' },
    ];
    for (const s of suppliers) {
      await client.query(
        `INSERT INTO suppliers (id, name, contact_name, phone, email, address, active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, true, $7, $8)`,
        [s.id, s.name, s.contact, s.phone, s.email, s.address, daysAgoIso(14), now],
      );
    }

    // 2. Seed Customers
    const customers = [
      { id: 'cust_rafiq', name: 'Rafiq Enterprise', phone: '+880 1715-220011', email: 'accounts@rafiqent.com', address: 'Banani Road 11, Dhaka' },
      { id: 'cust_sadia', name: 'Sadia Studio', phone: '+880 1819-445566', email: 'sadia@sadiastudio.co', address: 'Gulshan 2, Dhaka' },
      { id: 'cust_tanvir', name: 'Tanvir Ahmed', phone: '+880 1611-889900', email: 'tanvir.ahmed@mail.com', address: 'Uttara Sector 7, Dhaka' },
      { id: 'cust_greenleaf', name: 'Greenleaf Cafe', phone: '+880 1712-554433', email: 'billing@greenleafcafe.bd', address: 'Dhanmondi 27, Dhaka' },
    ];
    for (const c of customers) {
      await client.query(
        `INSERT INTO customers (id, name, phone, email, address, active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, true, $6, $7)`,
        [c.id, c.name, c.phone, c.email, c.address, daysAgoIso(12), now],
      );
    }

    // 3. Seed Products
    const products = [
      { id: 'prod_01', sku: 'ELC-1001', barcode: '890100100001', name: 'USB-C 65W GaN Fast Charger', category: 'Electronics', subcategory: 'Chargers & Cables', unit: 'pcs', cost: 165000, sale: 245000, tax: 5, stock: 24, low: 5 },
      { id: 'prod_02', sku: 'ELC-1002', barcode: '890100100002', name: 'Wireless Ergonomic Mouse', category: 'Electronics', subcategory: 'Input & Peripherals', unit: 'pcs', cost: 95000, sale: 149000, tax: 5, stock: 18, low: 5 },
      { id: 'prod_03', sku: 'ELC-1003', barcode: '890100100003', name: 'Mechanical Keyboard 75%', category: 'Electronics', subcategory: 'Input & Peripherals', unit: 'pcs', cost: 340000, sale: 485000, tax: 5, stock: 9, low: 3 },
      { id: 'prod_04', sku: 'ELC-1004', barcode: '890100100004', name: 'HDMI 2.1 Braided Cable 2m', category: 'Electronics', subcategory: 'Chargers & Cables', unit: 'pcs', cost: 32000, sale: 55000, tax: 5, stock: 35, low: 8 },
      { id: 'prod_05', sku: 'ELC-1005', barcode: '890100100005', name: 'USB-C 7-in-1 Hub Adapter', category: 'Electronics', subcategory: 'Chargers & Cables', unit: 'pcs', cost: 180000, sale: 275000, tax: 5, stock: 14, low: 4 },
      { id: 'prod_06', sku: 'ACC-2001', barcode: '890100200001', name: 'Aluminium Laptop Stand', category: 'Accessories', subcategory: 'Desk & Stands', unit: 'pcs', cost: 110000, sale: 175000, tax: 5, stock: 16, low: 4 },
      { id: 'prod_07', sku: 'ACC-2002', barcode: '890100200002', name: 'Felt Desk Mat 90x40cm', category: 'Accessories', subcategory: 'Desk & Stands', unit: 'pcs', cost: 48000, sale: 85000, tax: 5, stock: 22, low: 5 },
      { id: 'prod_08', sku: 'ACC-2003', barcode: '890100200003', name: 'Waterproof Laptop Sleeve 15"', category: 'Accessories', subcategory: 'Bags & Sleeves', unit: 'pcs', cost: 65000, sale: 115000, tax: 5, stock: 4, low: 5 },
      { id: 'prod_09', sku: 'BEV-3001', barcode: '890100300001', name: 'Sylhet Single-Origin Coffee 250g', category: 'Pantry', subcategory: 'Coffee & Tea', unit: 'pack', cost: 42000, sale: 68000, tax: 0, stock: 30, low: 6 },
      { id: 'prod_10', sku: 'BEV-3002', barcode: '890100300002', name: 'Premium Green Tea Tin 100g', category: 'Pantry', subcategory: 'Coffee & Tea', unit: 'tin', cost: 28000, sale: 45000, tax: 0, stock: 28, low: 6 },
      { id: 'prod_11', sku: 'BEV-3003', barcode: '890100300003', name: 'Artisan Dark Chocolate Bar', category: 'Pantry', subcategory: 'Snacks & Confectionery', unit: 'bar', cost: 19000, sale: 32000, tax: 0, stock: 42, low: 10 },
      { id: 'prod_12', sku: 'STN-4001', barcode: '890100400001', name: 'Hardcover Dotted Notebook A5', category: 'Stationery', subcategory: 'Notebooks & Paper', unit: 'pcs', cost: 22000, sale: 39000, tax: 5, stock: 40, low: 8 },
      { id: 'prod_13', sku: 'STN-4002', barcode: '890100400002', name: 'Fine-Tip Gel Pen Pack (6pcs)', category: 'Stationery', subcategory: 'Pens & Writing', unit: 'pack', cost: 16000, sale: 28000, tax: 5, stock: 50, low: 10 },
      { id: 'prod_14', sku: 'STN-4003', barcode: '890100400003', name: 'Thermal Receipt Paper Roll (5pcs)', category: 'Stationery', subcategory: 'Notebooks & Paper', unit: 'pack', cost: 35000, sale: 58000, tax: 5, stock: 3, low: 5 },
    ];

    let initialInventoryMinor = 0;
    for (const p of products) {
      await client.query(
        `INSERT INTO products
          (id, sku, barcode, name, category, subcategory, unit, cost_price_minor, sale_price_minor, tax_rate, stock_qty, low_stock_threshold, active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, true, $13, $14)`,
        [p.id, p.sku, p.barcode, p.name, p.category, p.subcategory, p.unit, p.cost, p.sale, p.tax, p.stock, p.low, daysAgoIso(10), now],
      );
      initialInventoryMinor += p.cost * p.stock;
    }

    // Demo products exist only now on a fresh database, so brand and unit them here too.
    await backfillSeedProductBrands();
    await backfillSeedProductUnits();

    const postSeedJournal = async (
      sourceType: string,
      sourceId: string,
      entryDate: string,
      description: string,
      lines: Array<{ accountId: string; debitMinor: number; creditMinor: number }>,
    ) => {
      const jeId = newId('je');
      await client.query(
        `INSERT INTO journal_entries (id, source_type, source_id, entry_date, description, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [jeId, sourceType, sourceId, entryDate, description, now],
      );
      for (const l of lines) {
        await client.query(
          `INSERT INTO journal_lines (id, journal_entry_id, account_id, debit_minor, credit_minor)
           VALUES ($1, $2, $3, $4, $5)`,
          [newId('jl'), jeId, l.accountId, l.debitMinor, l.creditMinor],
        );
      }
    };

    // 4. Opening Capital + Opening Inventory
    const openingCash = 5000000;
    const openingBank = 25000000;
    const openingWallet = 1500000;
    await postSeedJournal('OPENING_BALANCE', 'seed_opening_capital', daysAgoIso(10, 9), 'Initial owner capital & opening stock', [
      { accountId: ACCOUNT_IDS.CASH, debitMinor: openingCash, creditMinor: 0 },
      { accountId: ACCOUNT_IDS.BANK, debitMinor: openingBank, creditMinor: 0 },
      { accountId: ACCOUNT_IDS.MOBILE_WALLET, debitMinor: openingWallet, creditMinor: 0 },
      { accountId: ACCOUNT_IDS.INVENTORY, debitMinor: initialInventoryMinor, creditMinor: 0 },
      {
        accountId: ACCOUNT_IDS.OWNER_EQUITY,
        debitMinor: 0,
        creditMinor: openingCash + openingBank + openingWallet + initialInventoryMinor,
      },
    ]);

    // 5. Shifts
    const prevShiftId = 'shift_seed_001';
    await client.query(
      `INSERT INTO register_shifts
        (id, shift_no, cashier_name, status, opening_float_minor, expected_cash_minor, counted_cash_minor, variance_minor, notes, opened_at, closed_at)
       VALUES ($1, 'SHF-2026-0001', 'Arif Hossain', 'CLOSED', 1000000, 1488250, 1488250, 0, 'Balanced evening close', $2, $3)`,
      [prevShiftId, daysAgoIso(1, 9), daysAgoIso(1, 21)],
    );

    const openShiftId = 'shift_seed_002';
    await client.query(
      `INSERT INTO register_shifts
        (id, shift_no, cashier_name, status, opening_float_minor, expected_cash_minor, notes, opened_at)
       VALUES ($1, 'SHF-2026-0002', 'Farhana Rahman', 'OPEN', 1000000, 1000000, 'Morning counter float', $2)`,
      [openShiftId, daysAgoIso(0, 9)],
    );

    // 6. Seed 3 POS Sales
    const s1Id = 'sale_seed_001';
    const s1Date = daysAgoIso(1, 13);
    await client.query(
      `INSERT INTO sales
        (id, receipt_no, shift_id, customer_id, customer_name, status, subtotal_minor, discount_minor, tax_rate, tax_minor, total_minor, paid_minor, due_minor, refunded_minor, cost_minor, sold_at, created_at)
       VALUES ($1, 'POS-2026-0001', $2, NULL, 'Walk-in Customer', 'PAID', 490000, 25000, 5, 23250, 488250, 488250, 0, 0, 330000, $3, $3)`,
      [s1Id, prevShiftId, s1Date],
    );
    await client.query(
      `INSERT INTO sale_items (id, sale_id, product_id, product_name, sku, quantity, returned_qty, unit_price_minor, cost_price_minor, line_discount_minor, line_total_minor)
       VALUES ($1, $2, 'prod_01', 'USB-C 65W GaN Fast Charger', 'ELC-1001', 2, 0, 245000, 165000, 0, 490000)`,
      [newId('si'), s1Id],
    );
    await client.query(
      `INSERT INTO sale_payments (id, sale_id, shift_id, method, payment_account_id, amount_minor, tendered_minor, change_minor, reference, paid_at)
       VALUES ($1, $2, $3, 'CASH', $4, 488250, 500000, 11750, NULL, $5)`,
      [newId('sp'), s1Id, prevShiftId, ACCOUNT_IDS.CASH, s1Date],
    );
    await postSeedJournal('SALE', s1Id, s1Date, 'POS Sale POS-2026-0001 (Walk-in Customer)', [
      { accountId: ACCOUNT_IDS.CASH, debitMinor: 488250, creditMinor: 0 },
      { accountId: ACCOUNT_IDS.SALES_DISCOUNTS, debitMinor: 25000, creditMinor: 0 },
      { accountId: ACCOUNT_IDS.SALES_REVENUE, debitMinor: 0, creditMinor: 490000 },
      { accountId: ACCOUNT_IDS.VAT_PAYABLE, debitMinor: 0, creditMinor: 23250 },
      { accountId: ACCOUNT_IDS.COGS, debitMinor: 330000, creditMinor: 0 },
      { accountId: ACCOUNT_IDS.INVENTORY, debitMinor: 0, creditMinor: 330000 },
    ]);

    const s2Id = 'sale_seed_002';
    const s2Date = daysAgoIso(1, 16);
    await client.query(
      `INSERT INTO sales
        (id, receipt_no, shift_id, customer_id, customer_name, status, subtotal_minor, discount_minor, tax_rate, tax_minor, total_minor, paid_minor, due_minor, refunded_minor, cost_minor, sold_at, created_at)
       VALUES ($1, 'POS-2026-0002', $2, 'cust_rafiq', 'Rafiq Enterprise', 'PARTIALLY_PAID', 970000, 0, 5, 48500, 1018500, 600000, 418500, 0, 680000, $3, $3)`,
      [s2Id, prevShiftId, s2Date],
    );
    await client.query(
      `INSERT INTO sale_items (id, sale_id, product_id, product_name, sku, quantity, returned_qty, unit_price_minor, cost_price_minor, line_discount_minor, line_total_minor)
       VALUES ($1, $2, 'prod_03', 'Mechanical Keyboard 75%', 'ELC-1003', 2, 0, 485000, 340000, 0, 970000)`,
      [newId('si'), s2Id],
    );
    await client.query(
      `INSERT INTO sale_payments (id, sale_id, shift_id, method, payment_account_id, amount_minor, tendered_minor, change_minor, reference, paid_at)
       VALUES ($1, $2, $3, 'CARD', $4, 600000, 600000, 0, 'VISA-8841', $5)`,
      [newId('sp'), s2Id, prevShiftId, ACCOUNT_IDS.CARD, s2Date],
    );
    await postSeedJournal('SALE', s2Id, s2Date, 'POS Sale POS-2026-0002 (Rafiq Enterprise)', [
      { accountId: ACCOUNT_IDS.CARD, debitMinor: 600000, creditMinor: 0 },
      { accountId: ACCOUNT_IDS.ACCOUNTS_RECEIVABLE, debitMinor: 418500, creditMinor: 0 },
      { accountId: ACCOUNT_IDS.SALES_REVENUE, debitMinor: 0, creditMinor: 970000 },
      { accountId: ACCOUNT_IDS.VAT_PAYABLE, debitMinor: 0, creditMinor: 48500 },
      { accountId: ACCOUNT_IDS.COGS, debitMinor: 680000, creditMinor: 0 },
      { accountId: ACCOUNT_IDS.INVENTORY, debitMinor: 0, creditMinor: 680000 },
    ]);

    const s3Id = 'sale_seed_003';
    const s3Date = daysAgoIso(0, 11);
    await client.query(
      `INSERT INTO sales
        (id, receipt_no, shift_id, customer_id, customer_name, status, subtotal_minor, discount_minor, tax_rate, tax_minor, total_minor, paid_minor, due_minor, refunded_minor, cost_minor, sold_at, created_at)
       VALUES ($1, 'POS-2026-0003', $2, 'cust_greenleaf', 'Greenleaf Cafe', 'PAID', 294000, 0, 0, 0, 294000, 294000, 0, 0, 182000, $3, $3)`,
      [s3Id, openShiftId, s3Date],
    );
    await client.query(
      `INSERT INTO sale_items (id, sale_id, product_id, product_name, sku, quantity, returned_qty, unit_price_minor, cost_price_minor, line_discount_minor, line_total_minor)
       VALUES
        ($1, $2, 'prod_09', 'Sylhet Single-Origin Coffee 250g', 'BEV-3001', 3, 0, 68000, 42000, 0, 204000),
        ($3, $2, 'prod_10', 'Premium Green Tea Tin 100g', 'BEV-3002', 2, 0, 45000, 28000, 0, 90000)`,
      [newId('si'), s3Id, newId('si')],
    );
    await client.query(
      `INSERT INTO sale_payments (id, sale_id, shift_id, method, payment_account_id, amount_minor, tendered_minor, change_minor, reference, paid_at)
       VALUES ($1, $2, $3, 'MOBILE_WALLET', $4, 294000, 294000, 0, 'BKASH-992104', $5)`,
      [newId('sp'), s3Id, openShiftId, ACCOUNT_IDS.MOBILE_WALLET, s3Date],
    );
    await postSeedJournal('SALE', s3Id, s3Date, 'POS Sale POS-2026-0003 (Greenleaf Cafe)', [
      { accountId: ACCOUNT_IDS.MOBILE_WALLET, debitMinor: 294000, creditMinor: 0 },
      { accountId: ACCOUNT_IDS.SALES_REVENUE, debitMinor: 0, creditMinor: 294000 },
      { accountId: ACCOUNT_IDS.COGS, debitMinor: 182000, creditMinor: 0 },
      { accountId: ACCOUNT_IDS.INVENTORY, debitMinor: 0, creditMinor: 182000 },
    ]);

    // 7. Seed 1 Operating Expense
    const exp1Id = 'exp_seed_001';
    const expDate = daysAgoIso(3, 10);
    await client.query(
      `INSERT INTO expenses (id, category, description, vendor_name, amount_minor, expense_account_id, payment_account_id, spent_at, created_at)
       VALUES ($1, 'Store Rent & Office', 'Monthly retail shop rent — Banani outlet', 'Banani Plaza Management', 3500000, $2, $3, $4, $4)`,
      [exp1Id, ACCOUNT_IDS.RENT_OFFICE_EXPENSE, ACCOUNT_IDS.BANK, expDate],
    );
    await postSeedJournal('EXPENSE', exp1Id, expDate, 'Monthly retail shop rent — Banani outlet', [
      { accountId: ACCOUNT_IDS.RENT_OFFICE_EXPENSE, debitMinor: 3500000, creditMinor: 0 },
      { accountId: ACCOUNT_IDS.BANK, debitMinor: 0, creditMinor: 3500000 },
    ]);

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function ensureDbReady(): Promise<Pool> {
  const pool = getPool();
  if (!globalThis.__pinnaclePosInitPromise) {
    globalThis.__pinnaclePosInitPromise = initAndSeed(pool).catch((err) => {
      globalThis.__pinnaclePosInitPromise = undefined;
      throw err;
    });
  }
  await globalThis.__pinnaclePosInitPromise;
  return pool;
}

export function toIso(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  return String(val);
}
