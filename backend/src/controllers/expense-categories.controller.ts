import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { RequirePermission } from '../common/auth.guard';
import {
  createExpenseCategory,
  deleteExpenseCategory,
  listExpenseCategories,
  updateExpenseCategory,
} from '../domain/expense-category-service';

@Controller('expense-categories')
export class ExpenseCategoriesController {
  @Get()
  @RequirePermission('expenses:manage')
  async list(
    @Query('search') search?: string,
    @Query('activeOnly') activeOnly?: string,
  ) {
    return listExpenseCategories({
      search: search ?? undefined,
      activeOnly: activeOnly === 'true',
    });
  }

  @Post()
  @RequirePermission('expenses:manage')
  async create(@Body() body: Parameters<typeof createExpenseCategory>[0]) {
    return createExpenseCategory(body);
  }

  @Patch(':id')
  @RequirePermission('expenses:manage')
  async update(
    @Param('id') id: string,
    @Body() body: Parameters<typeof updateExpenseCategory>[1],
  ) {
    return updateExpenseCategory(id, body);
  }

  @Delete(':id')
  @RequirePermission('expenses:manage')
  async remove(@Param('id') id: string) {
    return deleteExpenseCategory(id);
  }
}
