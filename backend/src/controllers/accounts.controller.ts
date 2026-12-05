import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuditEvent } from '../common/audit.decorator';
import {
  RequireAnyPermission,
  RequireAuth,
  RequirePermission,
} from '../common/auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { formatAuditMinor } from '../domain/audit-service';
import {
  createChartAccount,
  createFundsTransfer,
  createManualJournal,
  createOpeningBalance,
  getAccountJournal,
  listAllChartAccounts,
  listChartAccountsPaginated,
  updateChartAccount,
} from '../domain/accounting';
import { assertAnyPermission, SESSION_COOKIE_NAME } from '../domain/auth';
import type { ChartAccount, UserAccount } from '../domain/types';

const ACCOUNT_TYPES = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'] as const;

@ApiTags('Accounts')
@ApiCookieAuth(SESSION_COOKIE_NAME)
@Controller('accounts')
export class AccountsController {
  @Get()
  @RequireAuth()
  @ApiOperation({
    summary: 'List chart of accounts (all or paginated)',
    description:
      'Omit `page` to return the full list of accounts with balances; pass `page` for paginated results with summary totals.',
  })
  @ApiQuery({ name: 'page', required: false, type: Number, description: 'Page number (enables paginated response)' })
  @ApiQuery({ name: 'search', required: false, description: 'Filter by account code, name, or type' })
  @ApiQuery({ name: 'type', required: false, enum: [...ACCOUNT_TYPES] })
  @ApiResponse({ status: 200, description: 'Chart of accounts list or paginated response.' })
  async list(
    @CurrentUser() user: UserAccount,
    @Query('page') pageParam?: string,
    @Query('search') search?: string,
    @Query('type') type?: string,
  ) {
    if (pageParam === undefined) {
      assertAnyPermission(user, [
        'accounts:view',
        'accounts:manage',
        'pos:sell',
        'sales:view',
        'sales:return',
        'purchases:manage',
        'expenses:manage',
      ]);
      return listAllChartAccounts();
    }

    assertAnyPermission(user, ['accounts:view', 'accounts:manage']);
    return listChartAccountsPaginated({
      search: search ?? undefined,
      type: type ?? undefined,
      page: Number(pageParam) || 1,
    });
  }

  @Post()
  @RequirePermission('accounts:manage')
  @AuditEvent({
    action: 'ACCOUNT_CREATE',
    module: 'ACCOUNTS',
    entityType: 'ChartAccount',
    getEntityId: ({ response }) => (response as ChartAccount | undefined)?.id ?? null,
    getEntityLabel: ({ response, body }) => {
      const a = response as ChartAccount | undefined;
      return a ? `${a.code} · ${a.name}` : (typeof body.code === 'string' ? body.code : null);
    },
    getSummary: ({ response, body }) => {
      const a = response as ChartAccount | undefined;
      return a
        ? `Created chart account ${a.code} — ${a.name} (${a.type})`
        : `Created chart account ${String(body.code ?? '')}`;
    },
  })
  @ApiOperation({ summary: 'Create a custom chart-of-accounts entry' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['code', 'name', 'type'],
      properties: {
        code: { type: 'string', example: '1050' },
        name: { type: 'string', example: 'Petty Cash Drawer' },
        type: { type: 'string', enum: [...ACCOUNT_TYPES], example: 'ASSET' },
        active: { type: 'boolean', example: true },
        isPaymentAccount: {
          type: 'boolean',
          example: true,
          description: 'Allowed only for ASSET accounts',
        },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Chart account created.' })
  async create(@Body() body: Parameters<typeof createChartAccount>[0]) {
    return createChartAccount(body);
  }

  @Post('transfers')
  @RequirePermission('accounts:manage')
  @AuditEvent({
    action: 'FUNDS_TRANSFER',
    module: 'ACCOUNTS',
    entityType: 'JournalEntry',
    getEntityId: ({ response }) => {
      const r = response as { journalEntryId?: string; id?: string } | undefined;
      return r?.journalEntryId ?? r?.id ?? null;
    },
    getSummary: ({ body }) =>
      `Transferred ${formatAuditMinor(Number(body.amountMinor ?? 0))} from ${String(body.fromAccountId ?? '')} to ${String(body.toAccountId ?? '')}`,
  })
  @ApiOperation({ summary: 'Transfer funds between two active payment accounts' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['fromAccountId', 'toAccountId', 'amountMinor', 'entryDate'],
      properties: {
        fromAccountId: { type: 'string', example: 'account_1000' },
        toAccountId: { type: 'string', example: 'account_1010' },
        amountMinor: { type: 'integer', example: 500000 },
        entryDate: { type: 'string', example: '2026-12-04' },
        description: { type: 'string', example: 'Cash deposit to bank' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Funds transfer journal recorded.' })
  async transfer(@Body() body: Parameters<typeof createFundsTransfer>[0]) {
    return createFundsTransfer(body);
  }

  @Post('opening-balances')
  @RequirePermission('accounts:manage')
  @AuditEvent({
    action: 'OPENING_BALANCE',
    module: 'ACCOUNTS',
    entityType: 'JournalEntry',
    getEntityId: ({ response }) => {
      const r = response as { journalEntryId?: string; id?: string } | undefined;
      return r?.journalEntryId ?? r?.id ?? null;
    },
    getSummary: ({ body }) =>
      `Posted opening balance of ${formatAuditMinor(Number(body.amountMinor ?? 0))} (${String(body.assetAccountId ?? '')} / ${String(body.equityAccountId ?? '')})`,
  })
  @ApiOperation({ summary: 'Post an opening balance entry (Asset vs. Equity)' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['assetAccountId', 'equityAccountId', 'amountMinor', 'entryDate'],
      properties: {
        assetAccountId: { type: 'string', example: 'account_1000' },
        equityAccountId: { type: 'string', example: 'account_3000' },
        amountMinor: { type: 'integer', example: 2500000 },
        entryDate: { type: 'string', example: '2026-12-01' },
        description: { type: 'string', example: 'Initial opening capital' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Opening balance journal recorded.' })
  async openingBalance(@Body() body: Parameters<typeof createOpeningBalance>[0]) {
    return createOpeningBalance(body);
  }

  @Post('journals')
  @RequirePermission('accounts:manage')
  @AuditEvent({
    action: 'MANUAL_JOURNAL',
    module: 'ACCOUNTS',
    entityType: 'JournalEntry',
    getEntityId: ({ response }) => {
      const r = response as { journalEntryId?: string; id?: string } | undefined;
      return r?.journalEntryId ?? r?.id ?? null;
    },
    getEntityLabel: ({ body }) =>
      typeof body.description === 'string' ? body.description.trim() : null,
    getSummary: ({ body }) => {
      const desc = String(body.description ?? '').trim();
      const lines = Array.isArray(body.lines) ? body.lines.length : 0;
      return `Posted manual journal (${lines} lines)${desc ? `: ${desc}` : ''}`;
    },
  })
  @ApiOperation({ summary: 'Create a balanced manual double-entry journal entry' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['entryDate', 'description', 'lines'],
      properties: {
        entryDate: { type: 'string', example: '2026-12-04' },
        description: { type: 'string', example: 'Month-end accrual adjustment' },
        lines: {
          type: 'array',
          minItems: 2,
          items: {
            type: 'object',
            required: ['accountId', 'debitMinor', 'creditMinor'],
            properties: {
              accountId: { type: 'string', example: 'account_5030' },
              debitMinor: { type: 'integer', minimum: 0, example: 100000 },
              creditMinor: { type: 'integer', minimum: 0, example: 0 },
              memo: { type: 'string' },
            },
          },
        },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Manual journal entry posted.' })
  async manualJournal(@Body() body: Parameters<typeof createManualJournal>[0]) {
    return createManualJournal(body);
  }

  @Get(':id/journal')
  @RequireAnyPermission(['accounts:view', 'accounts:manage'])
  @ApiOperation({ summary: 'Get general ledger journal lines with running balance for an account' })
  @ApiParam({ name: 'id', description: 'Chart account ID' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiResponse({ status: 200, description: 'Account ledger entries and running balance.' })
  async journal(@Param('id') id: string, @Query('page') page?: string) {
    return getAccountJournal(id, page ? Number(page) : undefined);
  }

  @Patch(':id')
  @RequirePermission('accounts:manage')
  @AuditEvent({
    action: 'ACCOUNT_UPDATE',
    module: 'ACCOUNTS',
    entityType: 'ChartAccount',
    getEntityId: ({ params, response }) =>
      (response as ChartAccount | undefined)?.id ?? params.id ?? null,
    getEntityLabel: ({ response }) => {
      const a = response as ChartAccount | undefined;
      return a ? `${a.code} · ${a.name}` : null;
    },
    getSummary: ({ params, response }) => {
      const a = response as ChartAccount | undefined;
      return a ? `Updated chart account ${a.code} — ${a.name}` : `Updated chart account ${params.id}`;
    },
  })
  @ApiOperation({ summary: 'Update a non-system chart account' })
  @ApiParam({ name: 'id', description: 'Chart account ID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        code: { type: 'string' },
        name: { type: 'string' },
        type: { type: 'string', enum: [...ACCOUNT_TYPES] },
        active: { type: 'boolean' },
        isPaymentAccount: { type: 'boolean' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Chart account updated.' })
  async update(
    @Param('id') id: string,
    @Body() body: Parameters<typeof updateChartAccount>[1],
  ) {
    return updateChartAccount(id, body);
  }
}
