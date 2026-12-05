import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuditEvent } from '../common/audit.decorator';
import { RequirePermission } from '../common/auth.guard';
import { formatAuditMinor } from '../domain/audit-service';
import { SESSION_COOKIE_NAME } from '../domain/auth';
import { createExpense, deleteExpense, listExpenses } from '../domain/pos-service';
import type { Expense } from '../domain/types';

@ApiTags('Expenses')
@ApiCookieAuth(SESSION_COOKIE_NAME)
@Controller('expenses')
export class ExpensesController {
  @Get()
  @RequirePermission('expenses:manage')
  @ApiOperation({ summary: 'List recent operating expenses' })
  @ApiResponse({ status: 200, description: 'Array of expenses.' })
  async list() {
    return listExpenses();
  }

  @Post()
  @RequirePermission('expenses:manage')
  @AuditEvent({
    action: 'EXPENSE_CREATE',
    module: 'EXPENSES',
    entityType: 'Expense',
    getEntityId: ({ response }) => (response as Expense | undefined)?.id ?? null,
    getEntityLabel: ({ response, body }) =>
      (response as Expense | undefined)?.description ??
      (typeof body.description === 'string' ? body.description : null),
    getSummary: ({ response, body }) => {
      const e = response as Expense | undefined;
      return e
        ? `Recorded expense "${e.description}" (${formatAuditMinor(e.amountMinor)}, ${e.category})`
        : `Recorded expense "${String(body.description ?? '')}"`;
    },
  })
  @ApiOperation({
    summary: 'Record an operating expense',
    description: 'Debits the chosen expense account and credits the payment account.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['description', 'amountMinor', 'expenseAccountId', 'paymentAccountId'],
      properties: {
        category: { type: 'string', example: 'Utilities' },
        description: { type: 'string', example: 'Monthly electricity bill' },
        vendorName: { type: 'string', example: 'DESCO' },
        amountMinor: { type: 'integer', example: 450000 },
        expenseAccountId: { type: 'string', example: 'account_5030' },
        paymentAccountId: { type: 'string', example: 'account_1000' },
        spentAt: { type: 'string', format: 'date-time' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Expense recorded.' })
  async create(@Body() body: Parameters<typeof createExpense>[0]) {
    return createExpense(body);
  }

  @Delete(':id')
  @RequirePermission('expenses:manage')
  @AuditEvent({
    action: 'EXPENSE_DELETE',
    module: 'EXPENSES',
    entityType: 'Expense',
    getEntityId: ({ params }) => params.id ?? null,
    getSummary: ({ params }) => `Deleted expense ${params.id}`,
  })
  @ApiOperation({ summary: 'Delete an expense and remove its journal entry' })
  @ApiParam({ name: 'id', description: 'Expense ID' })
  @ApiResponse({ status: 200, schema: { example: { ok: true } } })
  async remove(@Param('id') id: string) {
    await deleteExpense(id);
    return { ok: true };
  }
}
