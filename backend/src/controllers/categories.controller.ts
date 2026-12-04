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
import { RequireAnyPermission, RequirePermission } from '../common/auth.guard';
import { SESSION_COOKIE_NAME } from '../domain/auth';
import {
  createCategory,
  deleteCategory,
  listCategories,
  updateCategory,
} from '../domain/category-service';

@ApiTags('Categories')
@ApiCookieAuth(SESSION_COOKIE_NAME)
@Controller('categories')
export class CategoriesController {
  @Get()
  @RequireAnyPermission(['products:view', 'products:manage', 'pos:sell', 'purchases:manage'])
  @ApiOperation({ summary: 'List product categories and subcategories' })
  @ApiQuery({ name: 'search', required: false, description: 'Search by category name or description' })
  @ApiQuery({ name: 'activeOnly', required: false, type: Boolean })
  @ApiQuery({
    name: 'parentId',
    required: false,
    description: 'Parent category ID, `ROOT` for top-level only, or `ALL`',
  })
  @ApiResponse({ status: 200, description: 'Array of product categories.' })
  async list(
    @Query('search') search?: string,
    @Query('activeOnly') activeOnly?: string,
    @Query('parentId') parentId?: string,
  ) {
    return listCategories({
      search: search ?? undefined,
      activeOnly: activeOnly === 'true',
      parentId: parentId ?? undefined,
    });
  }

  @Post()
  @RequirePermission('products:manage')
  @ApiOperation({ summary: 'Create a product category or subcategory' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name'],
      properties: {
        parentId: { type: 'string', nullable: true, description: 'Parent category ID for a subcategory' },
        name: { type: 'string', example: 'Beverages' },
        description: { type: 'string', example: 'Soft drinks, juices, and water' },
        color: { type: 'string', example: '#2563eb' },
        sortOrder: { type: 'integer', example: 0 },
        active: { type: 'boolean', example: true },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Category created.' })
  async create(@Body() body: Parameters<typeof createCategory>[0]) {
    return createCategory(body);
  }

  @Patch(':id')
  @RequirePermission('products:manage')
  @ApiOperation({ summary: 'Update a product category' })
  @ApiParam({ name: 'id', description: 'Category ID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        parentId: { type: 'string', nullable: true },
        name: { type: 'string' },
        description: { type: 'string', nullable: true },
        color: { type: 'string' },
        sortOrder: { type: 'integer' },
        active: { type: 'boolean' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Category updated.' })
  async update(
    @Param('id') id: string,
    @Body() body: Parameters<typeof updateCategory>[1],
  ) {
    return updateCategory(id, body);
  }

  @Delete(':id')
  @RequirePermission('products:manage')
  @ApiOperation({ summary: 'Delete a product category (fails if it has subcategories or assigned products)' })
  @ApiParam({ name: 'id', description: 'Category ID' })
  @ApiResponse({ status: 200, schema: { example: { deleted: true } } })
  async remove(@Param('id') id: string) {
    return deleteCategory(id);
  }
}
