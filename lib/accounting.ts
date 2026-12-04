import { randomUUID } from 'node:crypto';
import { AppError, newId } from './db';
import { getPrisma, withPrismaTransaction, type PrismaTx } from './prisma';
import {
  ACCOUNT_IDS,
  type AccountJournalLine,
  type AccountSummary,
  type AccountType,
  type ChartAccount,
  type JournalSourceType,
} from './types';

export const PAGE_SIZE = 20;

const ALL_ACCOUNT_TYPES: AccountType[] = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'];

export function isDebitNormal(type: AccountType): boolean {
  return type === 'ASSET' || type === 'EXPENSE';
}

export interface JournalLineInput {
  accountId: string;
  debitMinor: number;
  creditMinor: number;
}

/**
 * Posts a balanced double-entry journal entry inside an active Prisma transaction.
 */
export async function postJournalEntry(
  tx: PrismaTx,
  entry: {
    sourceType: JournalSourceType;
    sourceId: string;
    entryDate: string;
    description: string;
    lines: JournalLineInput[];
  },
): Promise<string | null> {
  const lines = entry.lines.filter((l) => l.debitMinor > 0 || l.creditMinor > 0);
  if (lines.length === 0) return null;

  for (const line of lines) {
    if (
      !Number.isInteger(line.debitMinor) ||
      !Number.isInteger(line.creditMinor) ||
      line.debitMinor < 0 ||
      line.creditMinor < 0 ||
      (line.debitMinor > 0 && line.creditMinor > 0)
    ) {
      throw new AppError('Each journal line must have either a non-negative debit or credit integer amount.');
    }
  }

  const debits = lines.reduce((sum, l) => sum + l.debitMinor, 0);
  const credits = lines.reduce((sum, l) => sum + l.creditMinor, 0);
  if (debits !== credits) {
    throw new AppError(
      `Unbalanced journal entry for ${entry.sourceType} ${entry.sourceId}: debits (${debits}) != credits (${credits}).`,
    );
  }
  if (lines.length < 2) {
    throw new AppError('A journal entry requires at least two lines.');
  }

  const uniqueIds = [...new Set(lines.map((l) => l.accountId))];
  const found = await tx.chartAccount.findMany({
    where: { id: { in: uniqueIds } },
    select: { id: true, active: true },
  });

  if (found.length !== uniqueIds.length) {
    throw new AppError('Choose valid chart accounts for every journal line.');
  }
  if (found.some((a) => !a.active)) {
    throw new AppError('Journal entries can only be posted to active accounts.');
  }

  await tx.journalEntry.deleteMany({
    where: {
      sourceType: entry.sourceType,
      sourceId: entry.sourceId,
    },
  });

  const jeId = newId('je');
  await tx.journalEntry.create({
    data: {
      id: jeId,
      sourceType: entry.sourceType,
      sourceId: entry.sourceId,
      entryDate: new Date(entry.entryDate),
      description: entry.description.trim(),
      lines: {
        create: lines.map((l) => ({
          id: newId('jl'),
          accountId: l.accountId,
          debitMinor: BigInt(l.debitMinor),
          creditMinor: BigInt(l.creditMinor),
        })),
      },
    },
  });

  return jeId;
}

export async function removeJournalSource(
  tx: PrismaTx,
  sourceType: JournalSourceType,
  sourceId: string,
): Promise<void> {
  await tx.journalEntry.deleteMany({
    where: { sourceType, sourceId },
  });
}

export async function listAllChartAccounts(): Promise<ChartAccount[]> {
  const db = await getPrisma();
  const [accounts, lineSums] = await Promise.all([
    db.chartAccount.findMany({ orderBy: { code: 'asc' } }),
    db.journalLine.groupBy({
      by: ['accountId'],
      _sum: { debitMinor: true, creditMinor: true },
    }),
  ]);

  const sumByAccount = new Map(
    lineSums.map((s) => [
      s.accountId,
      {
        debits: Number(s._sum.debitMinor ?? 0n),
        credits: Number(s._sum.creditMinor ?? 0n),
      },
    ]),
  );

  return accounts.map((acc) => {
    const type = acc.type as AccountType;
    const sums = sumByAccount.get(acc.id);
    const debits = sums?.debits ?? 0;
    const credits = sums?.credits ?? 0;
    return {
      id: acc.id,
      code: acc.code,
      name: acc.name,
      type,
      active: acc.active,
      isSystem: acc.isSystem,
      isPaymentAccount: acc.isPaymentAccount,
      createdAt: acc.createdAt.toISOString(),
      updatedAt: acc.updatedAt.toISOString(),
      balanceMinor: isDebitNormal(type) ? debits - credits : credits - debits,
    };
  });
}

export async function listChartAccountsPaginated(query: { search?: string; type?: string; page?: number }) {
  const balances = await listAllChartAccounts();
  const search = query.search?.trim().toLowerCase();
  const typeFilter = query.type?.trim().toUpperCase();

  let filtered = balances;
  if (typeFilter && ALL_ACCOUNT_TYPES.includes(typeFilter as AccountType)) {
    filtered = filtered.filter((a) => a.type === typeFilter);
  }
  if (search) {
    filtered = filtered.filter((a) =>
      [a.code, a.name, a.type].some((v) => v.toLowerCase().includes(search)),
    );
  }

  const byType = {} as AccountSummary['byType'];
  for (const type of ALL_ACCOUNT_TYPES) {
    const group = balances.filter((a) => a.type === type);
    byType[type] = {
      count: group.length,
      balanceMinor: group.reduce((sum, a) => sum + a.balanceMinor, 0),
    };
  }

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const requested = query.page ?? 1;
  const page = Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, pageCount) : 1;

  return {
    items: filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    total: filtered.length,
    page,
    limit: PAGE_SIZE,
    pageCount,
    summary: {
      total: balances.length,
      active: balances.filter((a) => a.active).length,
      byType,
    } satisfies AccountSummary,
  };
}

export async function getAccountJournal(accountId: string, page?: number) {
  const db = await getPrisma();
  const account = await db.chartAccount.findUnique({ where: { id: accountId } });
  if (!account) throw new AppError('That account no longer exists.', 404);

  const lines = await db.journalLine.findMany({
    where: { accountId },
    include: { journalEntry: true },
    orderBy: [
      { journalEntry: { entryDate: 'asc' } },
      { journalEntry: { createdAt: 'asc' } },
      { id: 'asc' },
    ],
  });

  const accType = account.type as AccountType;
  const debitNormal = isDebitNormal(accType);
  let running = 0;
  const entries: AccountJournalLine[] = lines.map((line) => {
    const debit = Number(line.debitMinor);
    const credit = Number(line.creditMinor);
    running += debitNormal ? debit - credit : credit - debit;
    return {
      id: line.id,
      journalEntryId: line.journalEntryId,
      date: line.journalEntry.entryDate.toISOString(),
      description: line.journalEntry.description,
      sourceType: line.journalEntry.sourceType as JournalSourceType,
      sourceId: line.journalEntry.sourceId,
      debitMinor: debit,
      creditMinor: credit,
      balanceMinor: running,
    };
  });

  const totalDebitMinor = lines.reduce((sum, l) => sum + Number(l.debitMinor), 0);
  const totalCreditMinor = lines.reduce((sum, l) => sum + Number(l.creditMinor), 0);

  const pageCount = Math.max(1, Math.ceil(entries.length / PAGE_SIZE));
  const currentPage =
    page && Number.isSafeInteger(page) && page > 0 ? Math.min(page, pageCount) : pageCount;
  const pagedEntries = entries.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return {
    account: {
      id: account.id,
      code: account.code,
      name: account.name,
      type: accType,
      active: account.active,
      isSystem: account.isSystem,
      isPaymentAccount: account.isPaymentAccount,
    },
    entries: pagedEntries,
    totalDebitMinor,
    totalCreditMinor,
    closingBalanceMinor: running,
    pagination: {
      total: entries.length,
      page: currentPage,
      limit: PAGE_SIZE,
      pageCount,
    },
  };
}

export async function createChartAccount(input: {
  code: string;
  name: string;
  type: AccountType;
  active?: boolean;
  isPaymentAccount?: boolean;
}): Promise<ChartAccount> {
  const code = input.code.trim();
  const name = input.name.trim();
  if (!code || !name) throw new AppError('Account code and name are required.');
  if (!ALL_ACCOUNT_TYPES.includes(input.type)) throw new AppError('Invalid account type.');
  if (input.isPaymentAccount && input.type !== 'ASSET') {
    throw new AppError('Only asset accounts can be marked as payment accounts.');
  }

  return withPrismaTransaction(async (tx) => {
    const dup = await tx.chartAccount.findUnique({ where: { code }, select: { id: true } });
    if (dup) throw new AppError(`Account code ${code} already exists.`, 409);

    const id = `account_${code.replace(/[^a-zA-Z0-9]/g, '_')}_${randomUUID().slice(0, 6)}`;
    const created = await tx.chartAccount.create({
      data: {
        id,
        code,
        name,
        type: input.type,
        active: input.active ?? true,
        isSystem: false,
        isPaymentAccount: input.isPaymentAccount ?? false,
      },
    });

    return {
      id: created.id,
      code: created.code,
      name: created.name,
      type: created.type as AccountType,
      active: created.active,
      isSystem: created.isSystem,
      isPaymentAccount: created.isPaymentAccount,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
      balanceMinor: 0,
    };
  });
}

export async function updateChartAccount(
  id: string,
  input: {
    code?: string;
    name?: string;
    type?: AccountType;
    active?: boolean;
    isPaymentAccount?: boolean;
  },
): Promise<ChartAccount> {
  const updatedId = await withPrismaTransaction(async (tx) => {
    const account = await tx.chartAccount.findUnique({ where: { id } });
    if (!account) throw new AppError('That account no longer exists.', 404);
    if (account.isSystem) {
      throw new AppError('System accounts are managed by the accounting system.');
    }

    const nextCode = input.code !== undefined ? input.code.trim() : account.code;
    const nextName = input.name !== undefined ? input.name.trim() : account.name;
    const nextType = input.type ?? (account.type as AccountType);
    const nextActive = input.active !== undefined ? input.active : account.active;
    const nextIsPayment =
      input.isPaymentAccount !== undefined ? input.isPaymentAccount : account.isPaymentAccount;

    if (!nextCode || !nextName) throw new AppError('Account code and name are required.');
    if (nextIsPayment && nextType !== 'ASSET') {
      throw new AppError('Only asset accounts can be marked as payment accounts.');
    }

    const lineCount = await tx.journalLine.count({ where: { accountId: id } });
    if (lineCount > 0 && nextType !== account.type) {
      throw new AppError('An account with posted entries cannot change type.');
    }

    if (nextCode !== account.code) {
      const dup = await tx.chartAccount.findFirst({
        where: { code: nextCode, id: { not: id } },
        select: { id: true },
      });
      if (dup) throw new AppError(`Account code ${nextCode} already exists.`, 409);
    }

    await tx.chartAccount.update({
      where: { id },
      data: {
        code: nextCode,
        name: nextName,
        type: nextType,
        active: nextActive,
        isPaymentAccount: nextIsPayment,
      },
    });
    return id;
  });

  const all = await listAllChartAccounts();
  const found = all.find((a) => a.id === updatedId);
  if (!found) throw new AppError('Account disappeared after update.', 500);
  return found;
}

async function assertActivePaymentAccount(tx: PrismaTx, accountId: string): Promise<void> {
  const row = await tx.chartAccount.findUnique({
    where: { id: accountId },
    select: { id: true, active: true, type: true, isPaymentAccount: true },
  });
  if (!row || !row.active || row.type !== 'ASSET' || !row.isPaymentAccount) {
    throw new AppError('Choose an active cash or bank payment account.');
  }
}

export async function createFundsTransfer(input: {
  fromAccountId: string;
  toAccountId: string;
  amountMinor: number;
  entryDate: string;
  description?: string;
}) {
  if (input.fromAccountId === input.toAccountId) {
    throw new AppError('Choose two different accounts for the transfer.');
  }
  if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new AppError('Transfer amount must be greater than zero.');
  }

  return withPrismaTransaction(async (tx) => {
    await assertActivePaymentAccount(tx, input.fromAccountId);
    await assertActivePaymentAccount(tx, input.toAccountId);

    const agg = await tx.journalLine.aggregate({
      where: { accountId: input.fromAccountId },
      _sum: { debitMinor: true, creditMinor: true },
    });
    const available =
      Number(agg._sum.debitMinor ?? 0n) - Number(agg._sum.creditMinor ?? 0n);
    if (input.amountMinor > available) {
      throw new AppError('Transfer amount exceeds the source account balance.');
    }

    const id = await postJournalEntry(tx, {
      sourceType: 'TRANSFER',
      sourceId: randomUUID(),
      entryDate: new Date(input.entryDate).toISOString(),
      description: input.description?.trim() || 'Cash / bank transfer',
      lines: [
        { accountId: input.toAccountId, debitMinor: input.amountMinor, creditMinor: 0 },
        { accountId: input.fromAccountId, debitMinor: 0, creditMinor: input.amountMinor },
      ],
    });
    return { id };
  });
}

export async function createOpeningBalance(input: {
  assetAccountId: string;
  equityAccountId: string;
  amountMinor: number;
  entryDate: string;
  description?: string;
}) {
  if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new AppError('Opening balance amount must be greater than zero.');
  }
  return withPrismaTransaction(async (tx) => {
    await assertActivePaymentAccount(tx, input.assetAccountId);
    const equity = await tx.chartAccount.findUnique({
      where: { id: input.equityAccountId },
      select: { id: true, active: true, type: true },
    });
    if (!equity || !equity.active || equity.type !== 'EQUITY') {
      throw new AppError('Choose an active equity account.');
    }

    const id = await postJournalEntry(tx, {
      sourceType: 'OPENING_BALANCE',
      sourceId: randomUUID(),
      entryDate: new Date(input.entryDate).toISOString(),
      description: input.description?.trim() || 'Opening balance',
      lines: [
        { accountId: input.assetAccountId, debitMinor: input.amountMinor, creditMinor: 0 },
        { accountId: input.equityAccountId, debitMinor: 0, creditMinor: input.amountMinor },
      ],
    });
    return { id };
  });
}

export async function createManualJournal(input: {
  entryDate: string;
  description: string;
  lines: JournalLineInput[];
}) {
  if (!input.description?.trim()) throw new AppError('Description is required.');
  if (!Array.isArray(input.lines) || input.lines.length < 2) {
    throw new AppError('Manual journal entries need at least two lines.');
  }
  if (
    input.lines.some(
      (l) =>
        (l.debitMinor === 0 && l.creditMinor === 0) ||
        (l.debitMinor > 0 && l.creditMinor > 0),
    )
  ) {
    throw new AppError('Each journal line must have either a debit or a credit amount.');
  }
  const debitTotal = input.lines.reduce((s, l) => s + l.debitMinor, 0);
  const creditTotal = input.lines.reduce((s, l) => s + l.creditMinor, 0);
  if (debitTotal !== creditTotal || debitTotal <= 0) {
    throw new AppError('Journal debits and credits must balance and exceed zero.');
  }

  return withPrismaTransaction(async (tx) => {
    const id = await postJournalEntry(tx, {
      sourceType: 'MANUAL',
      sourceId: randomUUID(),
      entryDate: new Date(input.entryDate).toISOString(),
      description: input.description.trim(),
      lines: input.lines,
    });
    return { id };
  });
}

export async function getFinancialReports() {
  const db = await getPrisma();
  const [accounts, tbSums, recentEntries] = await Promise.all([
    listAllChartAccounts(),
    db.journalLine.groupBy({
      by: ['accountId'],
      _sum: { debitMinor: true, creditMinor: true },
    }),
    db.journalEntry.findMany({
      take: 30,
      orderBy: [{ entryDate: 'desc' }, { createdAt: 'desc' }],
      include: {
        lines: {
          include: { account: { select: { code: true, name: true } } },
          orderBy: [{ debitMinor: 'desc' }, { account: { code: 'asc' } }],
        },
      },
    }),
  ]);

  const tbSumMap = new Map(
    tbSums.map((s) => [
      s.accountId,
      {
        debit: Number(s._sum.debitMinor ?? 0n),
        credit: Number(s._sum.creditMinor ?? 0n),
      },
    ]),
  );

  const trialBalanceLines = accounts
    .map((acc) => {
      const sums = tbSumMap.get(acc.id);
      const debit = sums?.debit ?? 0;
      const credit = sums?.credit ?? 0;
      if (debit === 0 && credit === 0) return null;
      const net = debit - credit;
      return {
        accountId: acc.id,
        code: acc.code,
        name: acc.name,
        type: acc.type,
        periodDebitMinor: debit,
        periodCreditMinor: credit,
        endingDebitMinor: net > 0 ? net : 0,
        endingCreditMinor: net < 0 ? Math.abs(net) : 0,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);

  const totalTbDebits = trialBalanceLines.reduce((s, r) => s + r.endingDebitMinor, 0);
  const totalTbCredits = trialBalanceLines.reduce((s, r) => s + r.endingCreditMinor, 0);

  const revenueAccounts = accounts.filter((a) => a.type === 'REVENUE' && a.balanceMinor !== 0);
  const cogsAccounts = accounts.filter((a) => a.id === ACCOUNT_IDS.COGS && a.balanceMinor !== 0);
  const operatingExpenseAccounts = accounts.filter(
    (a) => a.type === 'EXPENSE' && a.id !== ACCOUNT_IDS.COGS && a.balanceMinor !== 0,
  );

  const netRevenueMinor = accounts
    .filter((a) => a.type === 'REVENUE')
    .reduce((s, a) => s + a.balanceMinor, 0);
  const cogsMinor = accounts
    .filter((a) => a.id === ACCOUNT_IDS.COGS)
    .reduce((s, a) => s + a.balanceMinor, 0);
  const grossProfitMinor = netRevenueMinor - cogsMinor;
  const operatingExpensesMinor = operatingExpenseAccounts.reduce((s, a) => s + a.balanceMinor, 0);
  const netProfitMinor = grossProfitMinor - operatingExpensesMinor;

  const assetAccounts = accounts.filter((a) => a.type === 'ASSET' && a.balanceMinor !== 0);
  const liabilityAccounts = accounts.filter((a) => a.type === 'LIABILITY' && a.balanceMinor !== 0);
  const equityAccounts = accounts.filter((a) => a.type === 'EQUITY' && a.balanceMinor !== 0);

  const totalAssetsMinor = accounts
    .filter((a) => a.type === 'ASSET')
    .reduce((s, a) => s + a.balanceMinor, 0);
  const totalLiabilitiesMinor = accounts
    .filter((a) => a.type === 'LIABILITY')
    .reduce((s, a) => s + a.balanceMinor, 0);
  const baseEquityMinor = accounts
    .filter((a) => a.type === 'EQUITY')
    .reduce((s, a) => s + a.balanceMinor, 0);
  const totalEquityWithEarningsMinor = baseEquityMinor + netProfitMinor;

  const recentJournals = recentEntries.map((je) => ({
    id: je.id,
    sourceType: je.sourceType as JournalSourceType,
    sourceId: je.sourceId,
    entryDate: je.entryDate.toISOString(),
    description: je.description,
    totalMinor: je.lines.reduce((s, l) => s + Number(l.debitMinor), 0),
    lines: je.lines.map((l) => ({
      id: l.id,
      accountId: l.accountId,
      accountCode: l.account.code,
      accountName: l.account.name,
      debitMinor: Number(l.debitMinor),
      creditMinor: Number(l.creditMinor),
    })),
  }));

  return {
    trialBalance: {
      lines: trialBalanceLines,
      totalDebitMinor: totalTbDebits,
      totalCreditMinor: totalTbCredits,
      balanced: totalTbDebits === totalTbCredits,
    },
    profitAndLoss: {
      revenueAccounts: revenueAccounts.map((a) => ({
        id: a.id,
        code: a.code,
        name: a.name,
        balanceMinor: a.balanceMinor,
      })),
      cogsAccounts: cogsAccounts.map((a) => ({
        id: a.id,
        code: a.code,
        name: a.name,
        balanceMinor: a.balanceMinor,
      })),
      operatingExpenseAccounts: operatingExpenseAccounts.map((a) => ({
        id: a.id,
        code: a.code,
        name: a.name,
        balanceMinor: a.balanceMinor,
      })),
      netRevenueMinor,
      cogsMinor,
      grossProfitMinor,
      operatingExpensesMinor,
      netProfitMinor,
    },
    balanceSheet: {
      assetAccounts: assetAccounts.map((a) => ({
        id: a.id,
        code: a.code,
        name: a.name,
        balanceMinor: a.balanceMinor,
      })),
      liabilityAccounts: liabilityAccounts.map((a) => ({
        id: a.id,
        code: a.code,
        name: a.name,
        balanceMinor: a.balanceMinor,
      })),
      equityAccounts: equityAccounts.map((a) => ({
        id: a.id,
        code: a.code,
        name: a.name,
        balanceMinor: a.balanceMinor,
      })),
      totalAssetsMinor,
      totalLiabilitiesMinor,
      baseEquityMinor,
      currentEarningsMinor: netProfitMinor,
      totalEquityWithEarningsMinor,
      balanced: totalAssetsMinor === totalLiabilitiesMinor + totalEquityWithEarningsMinor,
    },
    recentJournals,
  };
}
