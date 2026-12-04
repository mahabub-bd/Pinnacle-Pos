import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { RequireAnyPermission, RequirePermission } from '../common/auth.guard';
import {
  createCategory,
  deleteCategory,
  listCategories,
  updateCategory,
} from '../domain/category-service';

@Controller('categories')
export class CategoriesController {
  @Get()
  @RequireAnyPermission(['products:view', 'products:manage', 'pos:sell', 'purchases:manage'])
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
  async create(@Body() body: Parameters<typeof createCategory>[0]) {
    return createCategory(body);
  }

  @Patch(':id')
  @RequirePermission('products:manage')
  async update(
    @Param('id') id: string,
    @Body() body: Parameters<typeof updateCategory>[1],
  ) {
    return updateCategory(id, body);
  }

  @Delete(':id')
  @RequirePermission('products:manage')
  async remove(@Param('id') id: string) {
    return deleteCategory(id);
  }
}
