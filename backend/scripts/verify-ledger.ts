import 'dotenv/config';
import {
  getFinancialReports,
  createChartAccount,
  createFundsTransfer,
  createOpeningBalance,
  createManualJournal,
  getAccountJournal,
  listAllChartAccounts,
} from '../src/domain/accounting';
import {
  createPosSale,
  createSaleReturn,
  collectSaleDuePayment,
  createPurchase,
  payPurchaseDue,
  adjustProductStock,
  createExpense,
  getActiveShift,
  closeRegisterShift,
  openRegisterShift,
  listProducts,
  getDashboardSummary,
} from '../src/domain/pos-service';
import { getPool } from '../src/domain/db';

async function assertBalanced(step: string) {
  const rep = await getFinancialReports();
  if (!rep.trialBalance.balanced) {
    throw new Error(
      `Trial Balance UNBALANCED at ${step}: Dr=${rep.trialBalance.totalDebitMinor}, Cr=${rep.trialBalance.totalCreditMinor}`,
    );
  }
  if (!rep.balanceSheet.balanced) {
    throw new Error(
      `Balance Sheet UNBALANCED at ${step}: A=${rep.balanceSheet.totalAssetsMinor}, L+E=${
        rep.balanceSheet.totalLiabilitiesMinor + rep.balanceSheet.totalEquityWithEarningsMinor
      }`,
    );
  }
  console.log(
    `PASS [${step}] TB Dr=Cr=${rep.trialBalance.totalDebitMinor} | BS A=L+E=${rep.balanceSheet.totalAssetsMinor} | NetProfit=${rep.profitAndLoss.netProfitMinor}`,
  );
}

async function main() {
  try {
    await assertBalanced('1. Initial State');

    const products = await listProducts();
    const p1 = products.find((p) => p.sku === 'ELC-1001')!;
    const sale = await createPosSale({
      customerId: 'cust_sadia',
      orderDiscountMinor: 10000,
      taxRate: 5,
      items: [{ productId: p1.id, quantity: 2 }],
      payments: [
        { method: 'CASH', amountMinor: 200000, tenderedMinor: 250000 },
        { method: 'MOBILE_WALLET', amountMinor: 100000, reference: 'BKASH-TEST' },
      ],
    });
    await assertBalanced(`2. Split-Payment + Credit POS Sale (${sale.receiptNo})`);

    await collectSaleDuePayment(sale.id, {
      amountMinor: sale.dueMinor,
      method: 'BANK_TRANSFER',
      reference: 'NPSB-01',
    });
    await assertBalanced('3. Customer Due Collection (AR 1100)');

    await createSaleReturn(sale.id, {
      items: [{ saleItemId: sale.items[0].id, quantity: 1 }],
      refundMethod: 'CASH',
      reason: 'Damaged unit return',
    });
    await assertBalanced('4. Partial Sale Return + Inventory Restock + COGS Reversal');

    const po = await createPurchase({
      supplierId: 'sup_techzone',
      paidMinor: 500000,
      paymentAccountId: 'account_1010',
      items: [{ productId: p1.id, quantity: 10, unitCostMinor: 160000 }],
    });
    await assertBalanced('5. Inventory Purchase (Bank + AP 2000)');

    await payPurchaseDue(po.id, {
      amountMinor: po.dueMinor,
      paymentAccountId: 'account_1010',
      reference: 'AP-SETTLE',
    });
    await assertBalanced('6. Supplier Payable Settlement');

    await adjustProductStock({ productId: p1.id, qtyDelta: -1, reason: 'Broken demo unit' });
    await assertBalanced('7. Stock Shrinkage Adjustment (1200 -> 5120)');

    await createExpense({
      description: 'Store Fiber Internet',
      amountMinor: 250000,
      expenseAccountId: 'account_5030',
      paymentAccountId: 'account_1000',
    });
    await assertBalanced('8. Operating Expense');

    const code = `10${Math.floor(50 + Math.random() * 49)}`;
    const customAcc = await createChartAccount({
      code,
      name: `Wallet ${code}`,
      type: 'ASSET',
      isPaymentAccount: true,
    });
    await createFundsTransfer({
      fromAccountId: 'account_1000',
      toAccountId: customAcc.id,
      amountMinor: 100000,
      entryDate: new Date().toISOString(),
      description: 'Fund wallet',
    });
    await createOpeningBalance({
      assetAccountId: customAcc.id,
      equityAccountId: 'account_3000',
      amountMinor: 50000,
      entryDate: new Date().toISOString(),
      description: 'Extra owner capital',
    });
    await createManualJournal({
      entryDate: new Date().toISOString(),
      description: 'Reclassify marketing expense',
      lines: [
        { accountId: 'account_5020', debitMinor: 25000, creditMinor: 0 },
        { accountId: 'account_5060', debitMinor: 0, creditMinor: 25000 },
      ],
    });
    await assertBalanced('9. Custom COA + Transfer + Opening Balance + Manual Journal');

    const activeShift = await getActiveShift();
    if (activeShift) {
      await closeRegisterShift(activeShift.id, {
        countedCashMinor: activeShift.expectedCashMinor - 5000,
        notes: 'Short by 50 BDT',
      });
      await assertBalanced('10. Close Shift with Cash Variance (5130)');
      await openRegisterShift({ cashierName: 'Evening Cashier', openingFloatMinor: 1000000 });
      await assertBalanced('11. Reopen New Shift');
    }

    const [dash, accounts, cashJournal] = await Promise.all([
      getDashboardSummary(),
      listAllChartAccounts(),
      getAccountJournal('account_1000'),
    ]);
    console.log(
      `PASS [Summary] Accounts=${accounts.length} | CashLines=${cashJournal.pagination.total} | TodaySales=${dash.kpis.todaySalesCount}`,
    );
    console.log('ALL POSTGRESQL DOUBLE-ENTRY POS & COA CHECKS PASSED!');
  } finally {
    await getPool().end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
