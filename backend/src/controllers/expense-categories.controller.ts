import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermission } from '../common/auth.guard';
import { SESSION_COOKIE_NAME } from '../domain/auth';
import {
  createExpenseCategory,
  deleteExpenseCategory,
  listExpenseCategories,
  updateExpenseCategory,
} from '../domain/expense-category-service';

@ApiTags('Expense Categories')
@ApiCookieAuth(SESSION_COOKIE_NAME)
@Controller('expense-categories')
export class ExpenseCategoriesController {
  @Get()
  @RequirePermission('expenses:manage')
  @ApiOperation({ summary: 'List expense categories' })
  @ApiQuery({ name: 'search', required: false, description: 'Search by name, description, or default account' })
  @ApiQuery({ name: 'activeOnly', required: false, type: Boolean })
  @ApiResponse({ status: 200, description: 'Array of expense categories.' })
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
  @ApiOperation({ summary: 'Create an expense category' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string', example: 'Utilities' },
        description: { type: 'string', example: 'Electricity, water, and internet' },
        defaultAccountId: { type: 'string', nullable: true, example: 'account_5030' },
        color: { type: 'string', example: '#dc2626' },
        sortOrder: { type: 'integer', example: 0 },
        active: { type: 'boolean', example: true },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Expense category created.' })
  async create(@Body() body: Parameters<typeof createExpenseCategory>[0]) {
    return createExpenseCategory(body);
  }

  @Patch(':id')
  @RequirePermission('expenses:manage')
  @ApiOperation({ summary: 'Update an expense category' })
  @ApiParam({ name: 'id', description: 'Expense category ID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        description: { type: 'string', nullable: true },
        defaultAccountId: { type: 'string', nullable: true },
        color: { type: 'string' },
        sortOrder: { type: 'integer' },
        active: { type: 'boolean' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Expense category updated.' })
  async update(
    @Param('id') id: string,
    @Body() body: Parameters<typeof updateExpenseCategory>[1],
  ) {
    return updateExpenseCategory(id, body);
  }

  @Delete(':id')
  @RequirePermission('expenses:manage')
  @ApiOperation({ summary: 'Delete an expense category' })
  @ApiParam({ name: 'id', description: 'Expense category ID' })
  @ApiResponse({ status: 200, schema: { example: { deleted: true } } })
  async remove(@Param('id') id: string) {
    return deleteExpenseCategory(id);
  }
}
