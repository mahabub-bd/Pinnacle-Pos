import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { RequireAnyPermission, RequirePermission } from '../common/auth.guard';
import {
  adjustProductStock,
  createProduct,
  listProducts,
  updateProduct,
} from '../domain/pos-service';

@Controller('products')
export class ProductsController {
  @Get()
  @RequireAnyPermission(['products:view', 'products:manage', 'pos:sell', 'purchases:manage'])
  async list(
    @Query('search') search?: string,
    @Query('category') category?: string,
    @Query('subcategory') subcategory?: string,
    @Query('activeOnly') activeOnly?: string,
  ) {
    return listProducts({
      search: search ?? undefined,
      category: category ?? undefined,
      subcategory: subcategory ?? undefined,
      activeOnly: activeOnly === 'true',
    });
  }

  @Post()
  @RequirePermission('products:manage')
  async create(@Body() body: Parameters<typeof createProduct>[0]) {
    return createProduct(body);
  }

  @Patch(':id')
  @RequirePermission('products:manage')
  async update(
    @Param('id') id: string,
    @Body() body: Parameters<typeof updateProduct>[1],
  ) {
    return updateProduct(id, body);
  }

  @Post(':id/adjust')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('products:manage')
  async adjust(
    @Param('id') id: string,
    @Body() body: { qtyDelta: number; reason: string },
  ) {
    return adjustProductStock({
      productId: id,
      qtyDelta: body.qtyDelta,
      reason: body.reason,
    });
  }
}
