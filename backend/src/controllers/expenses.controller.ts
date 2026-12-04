import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { RequirePermission } from '../common/auth.guard';
import { createExpense, deleteExpense, listExpenses } from '../domain/pos-service';

@Controller('expenses')
export class ExpensesController {
  @Get()
  @RequirePermission('expenses:manage')
  async list() {
    return listExpenses();
  }

  @Post()
  @RequirePermission('expenses:manage')
  async create(@Body() body: Parameters<typeof createExpense>[0]) {
    return createExpense(body);
  }

  @Delete(':id')
  @RequirePermission('expenses:manage')
  async remove(@Param('id') id: string) {
    await deleteExpense(id);
    return { ok: true };
  }
}
