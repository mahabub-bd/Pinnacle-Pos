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
import { RequireAnyPermission, RequirePermission } from '../common/auth.guard';
import { SESSION_COOKIE_NAME } from '../domain/auth';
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
