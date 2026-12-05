import {
  Body,
  Controller,
  Delete,
  Get,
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
import { createBrand, deleteBrand, listBrands, updateBrand } from '../domain/brand-service';
import {
  exportBrandsWorkbook,
  exportDisposition,
  importBrandsWorkbook,
  MAX_IMPORT_BYTES,
  readUploadedWorkbook,
  XLSX_MIME,
  type UploadedWorkbookFile,
} from '../domain/bulk-excel';

@ApiTags('Brands')
@ApiCookieAuth(SESSION_COOKIE_NAME)
@Controller('brands')
export class BrandsController {
  @Get()
  @RequireAnyPermission(['products:view', 'products:manage', 'pos:sell', 'purchases:manage'])
  @ApiOperation({ summary: 'List product brands with catalog and stock-value rollups' })
  @ApiQuery({ name: 'search', required: false, description: 'Search by name, slug, or description' })
  @ApiQuery({ name: 'activeOnly', required: false, type: Boolean })
  @ApiResponse({ status: 200, description: 'Array of brands.' })
  async list(@Query('search') search?: string, @Query('activeOnly') activeOnly?: string) {
    return listBrands({
      search: search ?? undefined,
      activeOnly: activeOnly === 'true',
    });
  }

  @Get('export')
  @RequireAnyPermission(['products:view', 'products:manage'])
  @ApiOperation({
    summary: 'Export all brands as an .xlsx workbook',
    description: 'The exported workbook doubles as the import template; see its "Read Me" sheet.',
  })
  @ApiProduces(XLSX_MIME)
  @ApiResponse({ status: 200, description: 'Excel workbook download.' })
  async export(): Promise<StreamableFile> {
    const buffer = await exportBrandsWorkbook();
    return new StreamableFile(buffer, {
      type: XLSX_MIME,
      disposition: exportDisposition('brands'),
      length: buffer.length,
    });
  }

  @Post('import')
  @RequirePermission('products:manage')
  @ApiOperation({
    summary: 'Import brands from an .xlsx workbook',
    description:
      'Requires `products:manage`. Brands whose name already exists are skipped, never overwritten. Returns a per-row report.',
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
    return importBrandsWorkbook(readUploadedWorkbook(file));
  }

  @Post()
  @RequirePermission('products:manage')
  @ApiOperation({ summary: 'Create a brand' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string', example: 'TechZone' },
        description: { type: 'string', nullable: true },
        color: { type: 'string', example: '#1d4ed8' },
        sortOrder: { type: 'integer', example: 0 },
        active: { type: 'boolean', example: true },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Brand created.' })
  async create(@Body() body: Parameters<typeof createBrand>[0]) {
    return createBrand(body);
  }

  @Patch(':id')
  @RequirePermission('products:manage')
  @ApiOperation({ summary: 'Update a brand by ID' })
  @ApiParam({ name: 'id', description: 'Brand ID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        description: { type: 'string', nullable: true },
        color: { type: 'string' },
        sortOrder: { type: 'integer' },
        active: { type: 'boolean' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Brand updated.' })
  async update(@Param('id') id: string, @Body() body: Parameters<typeof updateBrand>[1]) {
    return updateBrand(id, body);
  }

  @Delete(':id')
  @RequirePermission('products:manage')
  @ApiOperation({ summary: 'Delete a brand (fails while products are still assigned to it)' })
  @ApiParam({ name: 'id', description: 'Brand ID' })
  @ApiResponse({ status: 200, schema: { example: { deleted: true } } })
  async remove(@Param('id') id: string) {
    return deleteBrand(id);
  }
}
