export const PERMISSIONS = [
  { key: 'dashboard:view', label: 'View Dashboard', group: 'Counter', description: 'View daily KPIs, low stock alerts, and summary' },
  { key: 'pos:sell', label: 'POS Checkout', group: 'Counter', description: 'Access POS terminal and process sales' },
  { key: 'shifts:manage', label: 'Manage Shifts', group: 'Counter', description: 'Open and close register shifts and Z-reports' },

  { key: 'sales:view', label: 'View Sales', group: 'Sales & Stock', description: 'Browse receipts, payment history, and sale details' },
  { key: 'sales:return', label: 'Returns & Due Collection', group: 'Sales & Stock', description: 'Process item returns and collect customer AR due' },
  { key: 'customers:manage', label: 'Manage Customers', group: 'Sales & Stock', description: 'View and create customer accounts (AR)' },
  { key: 'products:view', label: 'View Products', group: 'Sales & Stock', description: 'View product catalog, pricing, and stock levels' },
  { key: 'products:manage', label: 'Manage Products & Stock', group: 'Sales & Stock', description: 'Create/edit products and post stock adjustments' },
  { key: 'purchases:manage', label: 'Purchases & Suppliers', group: 'Sales & Stock', description: 'Record stock purchases, suppliers, and AP settlements' },

  { key: 'accounts:view', label: 'View Chart of Accounts', group: 'Double-Entry Ledger', description: 'Inspect chart of accounts and running account ledgers' },
  { key: 'accounts:manage', label: 'Manage Ledger & Journals', group: 'Double-Entry Ledger', description: 'Create accounts, funds transfers, opening balances, and manual journals' },
  { key: 'expenses:manage', label: 'Manage Expenses', group: 'Double-Entry Ledger', description: 'Record and delete operating expenses' },
  { key: 'reports:view', label: 'Financial Reports', group: 'Double-Entry Ledger', description: 'Access Trial Balance, P&L, Balance Sheet, and General Journal' },

  { key: 'users:view', label: 'View Users & Roles', group: 'Administration', description: 'View staff user directory and role permissions' },
  { key: 'users:manage', label: 'Manage Users & Roles', group: 'Administration', description: 'Create/edit/deactivate users and configure role permissions' },
  { key: 'audit:view', label: 'View Audit Logs', group: 'Administration', description: 'Inspect system activity trail, user actions, and security events' },
  { key: 'settings:manage', label: 'Business Settings', group: 'Administration', description: 'Update business profile, tax/VAT, POS rules, and receipt settings' },
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number]['key'];

export const ALL_PERMISSION_KEYS: PermissionKey[] = PERMISSIONS.map((p) => p.key);

export const PERMISSION_GROUPS = Array.from(new Set(PERMISSIONS.map((p) => p.group)));

export const SYSTEM_ROLE_IDS = {
  ADMIN: 'role_admin',
  MANAGER: 'role_manager',
  CASHIER: 'role_cashier',
  ACCOUNTANT: 'role_accountant',
} as const;

export interface SystemRoleSeed {
  id: string;
  code: string;
  name: string;
  description: string;
  permissions: PermissionKey[];
}

export const SYSTEM_ROLES: SystemRoleSeed[] = [
  {
    id: SYSTEM_ROLE_IDS.ADMIN,
    code: 'ADMIN',
    name: 'Administrator',
    description: 'Full unrestricted access to POS, inventory, accounting ledger, and user/role management.',
    permissions: [...ALL_PERMISSION_KEYS],
  },
  {
    id: SYSTEM_ROLE_IDS.MANAGER,
    code: 'MANAGER',
    name: 'Store Manager',
    description: 'Manages daily store operations, sales, returns, stock, purchases, expenses, and reports.',
    permissions: [
      'dashboard:view',
      'pos:sell',
      'shifts:manage',
      'sales:view',
      'sales:return',
      'customers:manage',
      'products:view',
      'products:manage',
      'purchases:manage',
      'accounts:view',
      'expenses:manage',
      'reports:view',
      'users:view',
      'audit:view',
    ],
  },
  {
    id: SYSTEM_ROLE_IDS.CASHIER,
    code: 'CASHIER',
    name: 'Cashier',
    description: 'Counter operator with POS checkout, shift management, receipt lookup, and customer entry.',
    permissions: [
      'dashboard:view',
      'pos:sell',
      'shifts:manage',
      'sales:view',
      'customers:manage',
      'products:view',
    ],
  },
  {
    id: SYSTEM_ROLE_IDS.ACCOUNTANT,
    code: 'ACCOUNTANT',
    name: 'Accountant',
    description: 'Full control over Chart of Accounts, journals, expenses, purchases, and financial reports.',
    permissions: [
      'dashboard:view',
      'sales:view',
      'customers:manage',
      'products:view',
      'purchases:manage',
      'accounts:view',
      'accounts:manage',
      'expenses:manage',
      'reports:view',
      'audit:view',
    ],
  },
];

export const ROUTE_PERMISSIONS: Array<{ path: string; anyOf: PermissionKey[] }> = [
  { path: '/', anyOf: ['dashboard:view'] },
  { path: '/pos', anyOf: ['pos:sell'] },
  { path: '/shifts', anyOf: ['shifts:manage'] },
  { path: '/sales', anyOf: ['sales:view', 'sales:return'] },
  { path: '/customers', anyOf: ['customers:manage'] },
  { path: '/products', anyOf: ['products:view', 'products:manage'] },
  { path: '/categories', anyOf: ['products:view', 'products:manage'] },
  { path: '/brands', anyOf: ['products:view', 'products:manage'] },
  { path: '/units', anyOf: ['products:view', 'products:manage'] },
  { path: '/inventory', anyOf: ['products:view', 'products:manage'] },
  { path: '/purchases', anyOf: ['purchases:manage'] },
  { path: '/accounts', anyOf: ['accounts:view', 'accounts:manage'] },
  { path: '/expenses', anyOf: ['expenses:manage'] },
  { path: '/expense-categories', anyOf: ['expenses:manage'] },
  { path: '/reports', anyOf: ['reports:view'] },
  { path: '/users', anyOf: ['users:view', 'users:manage'] },
  { path: '/audit-logs', anyOf: ['audit:view'] },
  { path: '/settings', anyOf: ['settings:manage'] },
];

export function isValidPermission(key: string): key is PermissionKey {
  return (ALL_PERMISSION_KEYS as string[]).includes(key);
}

export function sanitizePermissions(input: unknown): PermissionKey[] {
  if (!Array.isArray(input)) return [];
  const valid = new Set<PermissionKey>();
  for (const item of input) {
    if (typeof item === 'string' && isValidPermission(item)) {
      valid.add(item);
    }
  }
  return Array.from(valid);
}

export function userHasPermission(
  permissions: readonly string[] | undefined | null,
  permission: PermissionKey,
): boolean {
  if (!permissions) return false;
  return permissions.includes(permission);
}

export function userHasAnyPermission(
  permissions: readonly string[] | undefined | null,
  required: readonly PermissionKey[],
): boolean {
  if (!permissions) return false;
  if (required.length === 0) return true;
  return required.some((perm) => permissions.includes(perm));
}

export function canAccessRoute(
  pathname: string,
  permissions: readonly string[] | undefined | null,
): boolean {
  if (!permissions) return false;
  if (pathname === '/login') return true;
  const match = ROUTE_PERMISSIONS.find((r) =>
    r.path === '/' ? pathname === '/' : pathname === r.path || pathname.startsWith(`${r.path}/`),
  );
  if (!match) return true;
  return userHasAnyPermission(permissions, match.anyOf);
}

export function firstAllowedRoute(permissions: readonly string[] | undefined | null): string {
  if (!permissions) return '/login';
  for (const r of ROUTE_PERMISSIONS) {
    if (userHasAnyPermission(permissions, r.anyOf)) return r.path;
  }
  return '/';
}
