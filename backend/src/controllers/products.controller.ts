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
import { RequireAnyPermission, RequirePermission } from '../common/auth.guard';
import { SESSION_COOKIE_NAME } from '../domain/auth';
import type { Product } from '../domain/types';
import {
  adjustProductStock,
  createProduct,
  listProducts,
  updateProduct,
} from '../domain/pos-service';

@ApiTags('Products')
@ApiCookieAuth(SESSION_COOKIE_NAME)
@Controller('products')
export class ProductsController {
  @Get()
  @RequireAnyPermission(['products:view', 'products:manage', 'pos:sell', 'purchases:manage'])
  @ApiOperation({ summary: 'List products with optional filters' })
  @ApiQuery({ name: 'search', required: false, description: 'Search by name, SKU, or barcode' })
  @ApiQuery({ name: 'category', required: false, description: 'Filter by category name (or ALL)' })
  @ApiQuery({ name: 'subcategory', required: false, description: 'Filter by subcategory name (or ALL)' })
  @ApiQuery({ name: 'activeOnly', required: false, type: Boolean, description: 'Pass `true` for active products only' })
  @ApiResponse({ status: 200, description: 'Array of products.' })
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
  @AuditEvent({
    action: 'PRODUCT_CREATE',
    module: 'PRODUCTS',
    entityType: 'Product',
    getEntityId: ({ response }) => (response as Product | undefined)?.id ?? null,
    getEntityLabel: ({ response, body }) => {
      const p = response as Product | undefined;
      return p ? `${p.sku} · ${p.name}` : (typeof body.name === 'string' ? body.name : null);
    },
    getSummary: ({ response, body }) => {
      const p = response as Product | undefined;
      return p
        ? `Created product "${p.name}" (SKU: ${p.sku})`
        : `Created product "${String(body.name ?? '')}"`;
    },
  })
  @ApiOperation({ summary: 'Create a new product', description: 'Requires `products:manage` permission.' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['sku', 'name', 'costPriceMinor', 'salePriceMinor'],
      properties: {
        sku: { type: 'string', example: 'BEV-001' },
        barcode: { type: 'string', nullable: true, example: '8941100123456' },
        name: { type: 'string', example: 'Mineral Water 500ml' },
        category: { type: 'string', example: 'Beverages' },
        subcategory: { type: 'string', nullable: true, example: 'Water' },
        imageUrl: { type: 'string', nullable: true },
        unit: { type: 'string', example: 'pcs' },
        costPriceMinor: { type: 'integer', example: 1500 },
        salePriceMinor: { type: 'integer', example: 2500 },
        taxRate: { type: 'number', example: 5 },
        stockQty: { type: 'integer', example: 100 },
        lowStockThreshold: { type: 'integer', example: 10 },
        active: { type: 'boolean', example: true },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Product created.' })
  async create(@Body() body: Parameters<typeof createProduct>[0]) {
    return createProduct(body);
  }

  @Patch(':id')
  @RequirePermission('products:manage')
  @AuditEvent({
    action: 'PRODUCT_UPDATE',
    module: 'PRODUCTS',
    entityType: 'Product',
    getEntityId: ({ params, response }) => (response as Product | undefined)?.id ?? params.id ?? null,
    getEntityLabel: ({ response }) => {
      const p = response as Product | undefined;
      return p ? `${p.sku} · ${p.name}` : null;
    },
    getSummary: ({ params, response }) => {
      const p = response as Product | undefined;
      return p ? `Updated product "${p.name}" (SKU: ${p.sku})` : `Updated product ${params.id}`;
    },
  })
  @ApiOperation({ summary: 'Update a product by ID' })
  @ApiParam({ name: 'id', description: 'Product ID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        sku: { type: 'string' },
        barcode: { type: 'string', nullable: true },
        name: { type: 'string' },
        category: { type: 'string' },
        subcategory: { type: 'string', nullable: true },
        imageUrl: { type: 'string', nullable: true },
        unit: { type: 'string' },
        costPriceMinor: { type: 'integer' },
        salePriceMinor: { type: 'integer' },
        taxRate: { type: 'number' },
        lowStockThreshold: { type: 'integer' },
        active: { type: 'boolean' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Product updated.' })
  async update(
    @Param('id') id: string,
    @Body() body: Parameters<typeof updateProduct>[1],
  ) {
    return updateProduct(id, body);
  }

  @Post(':id/adjust')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('products:manage')
  @AuditEvent({
    action: 'STOCK_ADJUST',
    module: 'INVENTORY',
    entityType: 'Product',
    getEntityId: ({ params, response }) => (response as Product | undefined)?.id ?? params.id ?? null,
    getEntityLabel: ({ response }) => {
      const p = response as Product | undefined;
      return p ? `${p.sku} · ${p.name}` : null;
    },
    getSummary: ({ body, params, response }) => {
      const p = response as Product | undefined;
      const delta = Number(body.qtyDelta ?? 0);
      const sign = delta > 0 ? `+${delta}` : String(delta);
      const reason = String(body.reason ?? '').trim();
      return p
        ? `Adjusted stock for "${p.name}" (${p.sku}) by ${sign} → ${p.stockQty} ${p.unit}${reason ? ` (${reason})` : ''}`
        : `Adjusted stock for product ${params.id} by ${sign}`;
    },
  })
  @ApiOperation({
    summary: 'Adjust product stock quantity',
    description: 'Records a stock movement and posts the corresponding inventory adjustment journal entry.',
  })
  @ApiParam({ name: 'id', description: 'Product ID' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['qtyDelta', 'reason'],
      properties: {
        qtyDelta: { type: 'integer', example: -2, description: 'Non-zero integer delta' },
        reason: { type: 'string', example: 'Damaged in transit' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Updated product with adjusted stock.' })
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
