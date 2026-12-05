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
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuditEvent } from '../common/audit.decorator';
import { RequireAnyPermission, RequirePermission } from '../common/auth.guard';
import { SESSION_COOKIE_NAME } from '../domain/auth';
import type { Product } from '../domain/types';
import {
  exportDisposition,
  exportProductsWorkbook,
  importProductsWorkbook,
  MAX_IMPORT_BYTES,
  readUploadedWorkbook,
  XLSX_MIME,
  type UploadedWorkbookFile,
} from '../domain/bulk-excel';
import {
  adjustProductStock,
  createProduct,
  listProducts,
  listProductsPage,
  updateProduct,
} from '../domain/pos-service';

@ApiTags('Products')
@ApiCookieAuth(SESSION_COOKIE_NAME)
@Controller('products')
export class ProductsController {
  @Get()
  @RequireAnyPermission(['products:view', 'products:manage', 'pos:sell', 'purchases:manage'])
  @ApiOperation({
    summary: 'List products with optional filters',
    description:
      'Without `page`/`limit` this returns a plain array (used by POS and purchase entry to load the catalog). Supplying either returns a paginated envelope `{ items, total, page, limit, pageCount }`.',
  })
  @ApiQuery({ name: 'search', required: false, description: 'Search by name, SKU, barcode, brand, unit, or category' })
  @ApiQuery({ name: 'category', required: false, description: 'Filter by category name (or ALL)' })
  @ApiQuery({ name: 'subcategory', required: false, description: 'Filter by subcategory name (or ALL)' })
  @ApiQuery({ name: 'activeOnly', required: false, type: Boolean, description: 'Pass `true` for active products only' })
  @ApiQuery({ name: 'brandId', required: false, description: 'Filter by brand ID, or `UNBRANDED`' })
  @ApiQuery({ name: 'unitId', required: false, description: 'Filter by unit ID, or `UNASSIGNED`' })
  @ApiQuery({ name: 'page', required: false, type: Number, description: '1-based page number (enables pagination)' })
  @ApiQuery({ name: 'limit', required: false, type: Number, description: 'Rows per page (default 25, max 200)' })
  @ApiResponse({ status: 200, description: 'Array of products, or a paginated envelope when page/limit is supplied.' })
  async list(
    @Query('search') search?: string,
    @Query('category') category?: string,
    @Query('subcategory') subcategory?: string,
    @Query('activeOnly') activeOnly?: string,
    @Query('brandId') brandId?: string,
    @Query('unitId') unitId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const filters = {
      search: search ?? undefined,
      category: category ?? undefined,
      subcategory: subcategory ?? undefined,
      activeOnly: activeOnly === 'true',
      brandId: brandId ?? undefined,
      unitId: unitId ?? undefined,
    };
    // Pagination is opt-in so existing full-catalog callers (POS, purchases) are unaffected.
    if (page !== undefined || limit !== undefined) {
      return listProductsPage({
        ...filters,
        page: page !== undefined ? Number(page) : undefined,
        limit: limit !== undefined ? Number(limit) : undefined,
      });
    }
    return listProducts(filters);
  }

  @Get('export')
  @RequireAnyPermission(['products:view', 'products:manage'])
  @ApiOperation({
    summary: 'Export the product catalog as an .xlsx workbook',
    description: 'The exported workbook doubles as the import template; see its "Read Me" sheet.',
  })
  @ApiProduces(XLSX_MIME)
  @ApiResponse({ status: 200, description: 'Excel workbook download.' })
  async export(): Promise<StreamableFile> {
    const buffer = await exportProductsWorkbook();
    return new StreamableFile(buffer, {
      type: XLSX_MIME,
      disposition: exportDisposition('products'),
      length: buffer.length,
    });
  }

  @Post('import')
  @RequirePermission('products:manage')
  @ApiOperation({
    summary: 'Import products from an .xlsx workbook',
    description:
      'Requires `products:manage`. Rows whose SKU already exists are skipped, never overwritten. Brands named in the file are created automatically. Prices are read as BDT amounts. Returns a per-row report.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary', description: '.xlsx workbook (max 8 MB)' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Import report with created/skipped/failed counts.' })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_BYTES } }))
  async import(@UploadedFile() file: UploadedWorkbookFile | undefined) {
    return importProductsWorkbook(readUploadedWorkbook(file));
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
        brandId: { type: 'string', nullable: true, description: 'Brand ID, or null for unbranded' },
        category: { type: 'string', example: 'Beverages' },
        subcategory: { type: 'string', nullable: true, example: 'Water' },
        imageUrl: { type: 'string', nullable: true },
        unit: { type: 'string', example: 'pcs' },
        unitId: {
          type: 'string',
          nullable: true,
          description: 'Unit of measure ID. Overrides `unit` with the unit\'s abbreviation.',
        },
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
        brandId: { type: 'string', nullable: true },
        category: { type: 'string' },
        subcategory: { type: 'string', nullable: true },
        imageUrl: { type: 'string', nullable: true },
        unit: { type: 'string' },
        unitId: {
          type: 'string',
          nullable: true,
          description: 'Unit of measure ID, or null to unlink. Overrides `unit`.',
        },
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
