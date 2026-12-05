import type { PermissionKey } from './rbac';

export type AccountType = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';

export type JournalSourceType =
  | 'SALE'
  | 'SALE_RETURN'
  | 'CUSTOMER_PAYMENT'
  | 'PURCHASE'
  | 'SUPPLIER_PAYMENT'
  | 'STOCK_ADJUSTMENT'
  | 'EXPENSE'
  | 'SHIFT_VARIANCE'
  | 'TRANSFER'
  | 'OPENING_BALANCE'
  | 'MANUAL';

export type PaymentMethod = 'CASH' | 'BANK_TRANSFER' | 'CARD' | 'MOBILE_WALLET' | 'QR_PAYMENT' | 'OTHER';

export type SaleStatus = 'PAID' | 'PARTIALLY_PAID' | 'DUE' | 'REFUNDED' | 'PARTIALLY_REFUNDED';

export type PurchaseStatus = 'PAID' | 'PARTIALLY_PAID' | 'DUE';

export type ShiftStatus = 'OPEN' | 'CLOSED';

export const DEFAULT_PAYMENT_ACCOUNT_ID: Record<PaymentMethod, string> = {
  CASH: 'account_1000',
  BANK_TRANSFER: 'account_1010',
  CARD: 'account_1020',
  MOBILE_WALLET: 'account_1030',
  QR_PAYMENT: 'account_1050',
  OTHER: 'account_1040',
};

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  CASH: 'Cash',
  CARD: 'Card',
  MOBILE_WALLET: 'Mobile Wallet (MFS)',
  BANK_TRANSFER: 'Bank Transfer',
  QR_PAYMENT: 'QR Payment',
  OTHER: 'Other',
};

export const ACCOUNT_IDS = {
  CASH: 'account_1000',
  BANK: 'account_1010',
  CARD: 'account_1020',
  MOBILE_WALLET: 'account_1030',
  OTHER_PAYMENT: 'account_1040',
  QR_PAYMENT: 'account_1050',
  ACCOUNTS_RECEIVABLE: 'account_1100',
  INVENTORY: 'account_1200',
  ACCOUNTS_PAYABLE: 'account_2000',
  VAT_PAYABLE: 'account_2200',
  OWNER_EQUITY: 'account_3000',
  SALES_REVENUE: 'account_4000',
  SALES_RETURNS: 'account_4080',
  SALES_DISCOUNTS: 'account_4090',
  SALARY_EXPENSE: 'account_5000',
  SOFTWARE_EXPENSE: 'account_5010',
  MARKETING_EXPENSE: 'account_5020',
  UTILITIES_EXPENSE: 'account_5030',
  RENT_OFFICE_EXPENSE: 'account_5040',
  DELIVERY_EXPENSE: 'account_5050',
  OTHER_EXPENSE: 'account_5060',
  COGS: 'account_5100',
  STOCK_ADJUSTMENT: 'account_5120',
  CASH_OVER_SHORT: 'account_5130',
} as const;

export interface ChartAccount {
  id: string;
  code: string;
  name: string;
  type: AccountType;
  active: boolean;
  isSystem: boolean;
  isPaymentAccount: boolean;
  createdAt: string;
  updatedAt: string;
  balanceMinor: number;
}

export interface AccountSummary {
  total: number;
  active: number;
  byType: Record<AccountType, { count: number; balanceMinor: number }>;
}

export interface AccountJournalLine {
  id: string;
  journalEntryId: string;
  date: string;
  description: string;
  sourceType: JournalSourceType;
  sourceId: string;
  debitMinor: number;
  creditMinor: number;
  balanceMinor: number;
}

export interface ProductCategory {
  id: string;
  parentId: string | null;
  parentName: string | null;
  name: string;
  slug: string;
  description: string | null;
  color: string;
  active: boolean;
  sortOrder: number;
  subcategoryCount: number;
  productCount: number;
  totalStockQty: number;
  stockCostValueMinor: number;
  createdAt: string;
  updatedAt: string;
}

export interface Brand {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  color: string;
  active: boolean;
  sortOrder: number;
  productCount: number;
  totalStockQty: number;
  stockCostValueMinor: number;
  createdAt: string;
  updatedAt: string;
}

export interface Unit {
  id: string;
  name: string;
  /** Short form stored on products, e.g. "pcs" or "kg". */
  abbreviation: string;
  slug: string;
  description: string | null;
  color: string;
  active: boolean;
  sortOrder: number;
  productCount: number;
  totalStockQty: number;
  stockCostValueMinor: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  defaultAccountId: string | null;
  defaultAccountCode: string | null;
  defaultAccountName: string | null;
  color: string;
  active: boolean;
  sortOrder: number;
  expenseCount: number;
  totalAmountMinor: number;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  brandId: string | null;
  brandName: string | null;
  category: string;
  subcategory: string | null;
  imageUrl: string | null;
  unit: string;
  unitId: string | null;
  unitName: string | null;
  costPriceMinor: number;
  salePriceMinor: number;
  taxRate: number;
  stockQty: number;
  lowStockThreshold: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  rewardPoints: number;
  lifetimeEarnedPoints: number;
  lifetimeRedeemedPoints: number;
  totalSalesMinor: number;
  totalPaidMinor: number;
  dueMinor: number;
  saleCount: number;
}

export type RewardPointTransactionType = 'EARN' | 'REDEEM' | 'RETURN_REVERSAL' | 'ADJUSTMENT';

export interface RewardPointTransaction {
  id: string;
  customerId: string;
  customerName?: string;
  saleId: string | null;
  receiptNo?: string | null;
  type: RewardPointTransactionType;
  pointsDelta: number;
  balanceAfter: number;
  valueMinor: number;
  note: string;
  createdBy: string | null;
  createdAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  totalPurchasesMinor: number;
  totalPaidMinor: number;
  payableMinor: number;
  purchaseCount: number;
}

export interface SaleItem {
  id: string;
  saleId: string;
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  returnedQty: number;
  unitPriceMinor: number;
  costPriceMinor: number;
  lineDiscountMinor: number;
  lineTotalMinor: number;
}

export interface SalePayment {
  id: string;
  saleId: string;
  method: PaymentMethod;
  paymentAccountId: string;
  paymentAccountName?: string;
  amountMinor: number;
  tenderedMinor: number;
  changeMinor: number;
  reference: string | null;
  paidAt: string;
}

export interface Sale {
  id: string;
  receiptNo: string;
  shiftId: string | null;
  customerId: string | null;
  customerName: string;
  status: SaleStatus;
  subtotalMinor: number;
  discountMinor: number;
  taxRate: number;
  taxMinor: number;
  totalMinor: number;
  paidMinor: number;
  dueMinor: number;
  refundedMinor: number;
  costMinor: number;
  revenueAccountId: string;
  discountAccountId: string;
  pointsEarned: number;
  pointsRedeemed: number;
  pointsDiscountMinor: number;
  notes: string | null;
  soldAt: string;
  createdAt: string;
  items: SaleItem[];
  payments: SalePayment[];
}

export interface RegisterShift {
  id: string;
  shiftNo: string;
  cashierName: string;
  status: ShiftStatus;
  openingFloatMinor: number;
  expectedCashMinor: number;
  countedCashMinor: number | null;
  varianceMinor: number | null;
  cashSalesMinor: number;
  cardSalesMinor: number;
  mobileSalesMinor: number;
  bankSalesMinor: number;
  qrSalesMinor: number;
  otherSalesMinor: number;
  creditSalesMinor: number;
  refundsCashMinor: number;
  saleCount: number;
  totalSalesMinor: number;
  notes: string | null;
  openedAt: string;
  closedAt: string | null;
}

export interface PurchaseItem {
  id: string;
  purchaseId: string;
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitCostMinor: number;
  lineTotalMinor: number;
}

export interface PurchasePayment {
  id: string;
  purchaseId: string;
  paymentAccountId: string | null;
  paymentAccountCode?: string | null;
  paymentAccountName?: string | null;
  amountMinor: number;
  reference: string | null;
  note: string | null;
  paidAt: string;
  isInitial?: boolean;
}

export interface Purchase {
  id: string;
  referenceNo: string;
  supplierId: string | null;
  supplierName: string;
  status: PurchaseStatus;
  totalMinor: number;
  paidMinor: number;
  dueMinor: number;
  paymentAccountId: string | null;
  paymentAccountCode?: string | null;
  paymentAccountName?: string | null;
  supplierContactName?: string | null;
  supplierPhone?: string | null;
  supplierEmail?: string | null;
  supplierAddress?: string | null;
  notes: string | null;
  purchasedAt: string;
  createdAt: string;
  items: PurchaseItem[];
  payments?: PurchasePayment[];
}

export interface Expense {
  id: string;
  category: string;
  description: string;
  vendorName: string | null;
  amountMinor: number;
  expenseAccountId: string;
  expenseAccountCode?: string;
  expenseAccountName?: string;
  paymentAccountId: string;
  paymentAccountCode?: string;
  paymentAccountName?: string;
  spentAt: string;
  createdAt: string;
}

export interface StoreSettings {
  id: number;
  storeName: string;
  tagline: string;
  phone: string;
  email: string;
  website: string;
  logoUrl: string;
  address: string;
  vatBin: string;
  currencyCode: string;
  currencySymbol: string;
  defaultTaxRate: number;
  invoicePrefix: string;
  returnPolicyDays: number;
  lowStockAlertDefault: number;
  requireOpenShift: boolean;
  allowNegativeStock: boolean;
  fiscalYearStartMonth: number;
  loyaltyEnabled: boolean;
  loyaltyEarnSpendMinor: number;
  loyaltyPointValueMinor: number;
  loyaltyMinRedeemPoints: number;
  receiptFooter: string;
  updatedAt: string;
}

export interface Role {
  id: string;
  code: string;
  name: string;
  description: string | null;
  permissions: PermissionKey[];
  isSystem: boolean;
  userCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface UserAccount {
  id: string;
  fullName: string;
  username: string;
  email: string | null;
  phone: string | null;
  roleId: string;
  roleCode: string;
  roleName: string;
  permissions: PermissionKey[];
  active: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type StockMovementType = 'PURCHASE' | 'SALE' | 'ADJUSTMENT';

export interface StockMovement {
  id: string;
  type: StockMovementType;
  referenceNo: string;
  productId: string;
  sku: string;
  productName: string;
  qtyDelta: number;
  unitCostMinor: number;
  valueMinor: number;
  note: string;
  occurredAt: string;
}

export interface CategoryInventoryStat {
  category: string;
  skuCount: number;
  totalUnits: number;
  costValueMinor: number;
  retailValueMinor: number;
  lowStockCount: number;
  outOfStockCount: number;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  pageCount: number;
}

export interface ProductPage extends Paginated<Product> {
  /** Catalog-wide KPIs for the current filter, used by the Products summary tiles. */
  summary: {
    totalSkus: number;
    totalUnits: number;
    stockValueMinor: number;
    lowStock: number;
  };
}

export interface InventoryOverview {
  summary: {
    totalSkus: number;
    activeSkus: number;
    totalUnits: number;
    costValueMinor: number;
    retailValueMinor: number;
    potentialMarginMinor: number;
    potentialMarginPct: number;
    lowStockCount: number;
    outOfStockCount: number;
    ledgerInventoryBalanceMinor: number;
  };
  categories: CategoryInventoryStat[];
  products: Product[];
  /** Server-side page of the Stock tab, filtered by search/category/stock. */
  stockPage: Paginated<Product>;
  reorderQueue: Array<
    Product & {
      suggestedReorderQty: number;
      estimatedRestockCostMinor: number;
    }
  >;
}

export interface StocktakeItem {
  id: string;
  stocktakeId: string;
  productId: string;
  sku: string;
  productName: string;
  expectedQty: number;
  countedQty: number;
  varianceQty: number;
  unitCostMinor: number;
  varianceValueMinor: number;
}

export interface Stocktake {
  id: string;
  stocktakeNo: string;
  categoryScope: string;
  conductedBy: string;
  itemsCounted: number;
  varianceItems: number;
  netQtyVariance: number;
  netValueVarianceMinor: number;
  notes: string | null;
  completedAt: string;
  items: StocktakeItem[];
}

export interface DashboardSummary {
  kpis: {
    todaySalesCount: number;
    todaySalesMinor: number;
    todayCollectedMinor: number;
    todayProfitMinor: number;
    todayDiscountsMinor: number;
    todayExpensesMinor: number;
    yesterdaySalesMinor: number;
    yesterdaySalesCount: number;
    salesDeltaPct: number | null;
    mtdSalesCount: number;
    mtdSalesMinor: number;
    mtdProfitMinor: number;
    mtdExpensesMinor: number;
    avgOrderValueMinor: number;
    cashOnHandMinor: number;
    totalLiquidCashMinor: number;
    inventoryValueMinor: number;
    receivablesMinor: number;
    payablesMinor: number;
    vatPayableMinor: number;
    netRevenueMinor: number;
    salesDiscountsMinor: number;
    cogsMinor: number;
    operatingExpensesMinor: number;
    grossProfitMinor: number;
    netProfitMinor: number;
    grossMarginPct: number;
    totalProducts: number;
    activeProducts: number;
    totalUnitsOnHand: number;
    lowStockCount: number;
    outOfStockCount: number;
    totalCustomers: number;
    totalRewardPointsLiability: number;
  };
  booksHealth: {
    totalAssetsMinor: number;
    totalLiabilitiesMinor: number;
    totalEquityWithEarningsMinor: number;
    balanced: boolean;
  };
  paymentAccounts: Array<{
    id: string;
    code: string;
    name: string;
    balanceMinor: number;
  }>;
  activeShift: RegisterShift | null;
  lowStockProducts: Product[];
  dailyTrend: Array<{
    day: string;
    label: string;
    salesMinor: number;
    profitMinor: number;
    expensesMinor: number;
    count: number;
  }>;
  paymentMix: Array<{
    method: string;
    amountMinor: number;
    count: number;
    pct: number;
  }>;
  topProducts: Array<{
    productId: string;
    sku: string;
    name: string;
    category: string;
    qtySold: number;
    revenueMinor: number;
    profitMinor: number;
  }>;
  categorySales: Array<{
    category: string;
    unitsSold: number;
    revenueMinor: number;
    pct: number;
  }>;
  expenseBreakdown: {
    byCategory: Array<{
      category: string;
      count: number;
      amountMinor: number;
      pct: number;
    }>;
    recent: Array<{
      id: string;
      category: string;
      description: string;
      vendorName: string | null;
      amountMinor: number;
      spentAt: string;
    }>;
  };
  topCustomers: Array<{
    id: string;
    name: string;
    phone: string | null;
    rewardPoints: number;
    totalSpentMinor: number;
    dueMinor: number;
  }>;
  recentSales: Sale[];
}

export interface ReportAccountLine {
  id: string;
  code: string;
  name: string;
  balanceMinor: number;
}

export interface ComprehensiveReport {
  range: {
    from: string | null;
    to: string | null;
  };
  trialBalance: {
    lines: Array<{
      accountId: string;
      code: string;
      name: string;
      type: AccountType;
      periodDebitMinor: number;
      periodCreditMinor: number;
      endingDebitMinor: number;
      endingCreditMinor: number;
    }>;
    totalDebitMinor: number;
    totalCreditMinor: number;
    balanced: boolean;
  };
  profitAndLoss: {
    revenueAccounts: ReportAccountLine[];
    cogsAccounts: ReportAccountLine[];
    operatingExpenseAccounts: ReportAccountLine[];
    netRevenueMinor: number;
    cogsMinor: number;
    grossProfitMinor: number;
    operatingExpensesMinor: number;
    netProfitMinor: number;
  };
  balanceSheet: {
    assetAccounts: ReportAccountLine[];
    liabilityAccounts: ReportAccountLine[];
    equityAccounts: ReportAccountLine[];
    totalAssetsMinor: number;
    totalLiabilitiesMinor: number;
    baseEquityMinor: number;
    currentEarningsMinor: number;
    totalEquityWithEarningsMinor: number;
    balanced: boolean;
  };
  recentJournals: Array<{
    id: string;
    sourceType: JournalSourceType;
    sourceId: string;
    entryDate: string;
    description: string;
    totalMinor: number;
    lines: Array<{
      id: string;
      accountId: string;
      accountCode: string;
      accountName: string;
      debitMinor: number;
      creditMinor: number;
    }>;
  }>;
  salesReport: {
    summary: {
      totalOrders: number;
      grossSubtotalMinor: number;
      grossTotalMinor: number;
      discountsMinor: number;
      taxMinor: number;
      refundsMinor: number;
      netRevenueMinor: number;
      netSalesWithTaxMinor: number;
      cogsMinor: number;
      grossProfitMinor: number;
      grossMarginPct: number;
      avgTicketMinor: number;
      collectedMinor: number;
      dueMinor: number;
    };
    byDay: Array<{
      date: string;
      orders: number;
      revenueMinor: number;
      taxMinor: number;
      costMinor: number;
      profitMinor: number;
    }>;
    byCategory: Array<{
      category: string;
      unitsSold: number;
      revenueMinor: number;
      costMinor: number;
      profitMinor: number;
    }>;
    byPaymentMethod: Array<{
      method: string;
      transactions: number;
      amountMinor: number;
    }>;
    topProducts: Array<{
      productId: string;
      sku: string;
      name: string;
      category: string;
      subcategory: string | null;
      qtySold: number;
      revenueMinor: number;
      costMinor: number;
      profitMinor: number;
    }>;
  };
  expenseReport: {
    summary: {
      expenseCount: number;
      totalExpensesMinor: number;
      avgExpenseMinor: number;
    };
    byCategory: Array<{
      category: string;
      count: number;
      amountMinor: number;
      pct: number;
    }>;
    byAccount: Array<{
      accountId: string;
      accountCode: string;
      accountName: string;
      count: number;
      amountMinor: number;
    }>;
    recentExpenses: Array<{
      id: string;
      category: string;
      description: string;
      vendorName: string | null;
      amountMinor: number;
      expenseAccountName: string;
      paymentAccountName: string;
      spentAt: string;
    }>;
  };
  taxReport: {
    taxableSalesMinor: number;
    taxCollectedMinor: number;
    taxRefundedMinor: number;
    netTaxLiabilityMinor: number;
    byRate: Array<{
      taxRate: number;
      orders: number;
      taxableBaseMinor: number;
      taxMinor: number;
    }>;
  };
  inventorySummary: {
    totalSkus: number;
    activeSkus: number;
    totalUnits: number;
    lowStockCount: number;
    outOfStockCount: number;
    costValuationMinor: number;
    retailValuationMinor: number;
    potentialMarginMinor: number;
    byCategory: Array<{
      category: string;
      skuCount: number;
      totalUnits: number;
      costValuationMinor: number;
      retailValuationMinor: number;
    }>;
  };
}

export type AuditStatus = 'SUCCESS' | 'FAILURE';

export type AuditModule =
  | 'AUTH'
  | 'SALES'
  | 'SHIFTS'
  | 'PRODUCTS'
  | 'CATEGORIES'
  | 'INVENTORY'
  | 'CUSTOMERS'
  | 'SUPPLIERS'
  | 'PURCHASES'
  | 'ACCOUNTS'
  | 'EXPENSES'
  | 'USERS'
  | 'ROLES'
  | 'SETTINGS'
  | 'SYSTEM';

export interface AuditLogEntry {
  id: string;
  actorId: string | null;
  actorName: string;
  actorUsername: string | null;
  actorRole: string | null;
  action: string;
  module: string;
  entityType: string;
  entityId: string | null;
  entityLabel: string | null;
  summary: string;
  status: AuditStatus;
  method: string | null;
  path: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface AuditLogActorFacet {
  id: string | null;
  name: string;
  username: string | null;
}

export interface AuditLogsPageData {
  items: AuditLogEntry[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  summary: {
    totalEvents: number;
    todayEvents: number;
    failedEvents: number;
    uniqueActors: number;
  };
  facets: {
    modules: string[];
    actions: string[];
    actors: AuditLogActorFacet[];
  };
}
