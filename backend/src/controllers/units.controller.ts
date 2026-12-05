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
import {
  exportDisposition,
  exportUnitsWorkbook,
  importUnitsWorkbook,
  MAX_IMPORT_BYTES,
  readUploadedWorkbook,
  XLSX_MIME,
  type UploadedWorkbookFile,
} from '../domain/bulk-excel';
import { createUnit, deleteUnit, listUnits, updateUnit } from '../domain/unit-service';

@ApiTags('Units')
@ApiCookieAuth(SESSION_COOKIE_NAME)
@Controller('units')
export class UnitsController {
  @Get()
  @RequireAnyPermission(['products:view', 'products:manage', 'pos:sell', 'purchases:manage'])
  @ApiOperation({ summary: 'List units of measure with catalog and stock-value rollups' })
  @ApiQuery({
    name: 'search',
    required: false,
    description: 'Search by name, abbreviation, slug, or description',
  })
  @ApiQuery({ name: 'activeOnly', required: false, type: Boolean })
  @ApiResponse({ status: 200, description: 'Array of units.' })
  async list(@Query('search') search?: string, @Query('activeOnly') activeOnly?: string) {
    return listUnits({
      search: search ?? undefined,
      activeOnly: activeOnly === 'true',
    });
  }

  @Get('export')
  @RequireAnyPermission(['products:view', 'products:manage'])
  @ApiOperation({
    summary: 'Export all units as an .xlsx workbook',
    description: 'The exported workbook doubles as the import template; see its "Read Me" sheet.',
  })
  @ApiProduces(XLSX_MIME)
  @ApiResponse({ status: 200, description: 'Excel workbook download.' })
  async export(): Promise<StreamableFile> {
    const buffer = await exportUnitsWorkbook();
    return new StreamableFile(buffer, {
      type: XLSX_MIME,
      disposition: exportDisposition('units'),
      length: buffer.length,
    });
  }

  @Post('import')
  @RequirePermission('products:manage')
  @ApiOperation({
    summary: 'Import units from an .xlsx workbook',
    description:
      'Requires `products:manage`. Units whose name or abbreviation already exists are skipped, never overwritten. Returns a per-row report.',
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
    return importUnitsWorkbook(readUploadedWorkbook(file));
  }

  @Post()
  @RequirePermission('products:manage')
  @ApiOperation({ summary: 'Create a unit of measure' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name', 'abbreviation'],
      properties: {
        name: { type: 'string', example: 'Pieces' },
        abbreviation: { type: 'string', example: 'pcs' },
        description: { type: 'string', nullable: true },
        color: { type: 'string', example: '#1d4ed8' },
        sortOrder: { type: 'integer', example: 0 },
        active: { type: 'boolean', example: true },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Unit created.' })
  async create(@Body() body: Parameters<typeof createUnit>[0]) {
    return createUnit(body);
  }

  @Patch(':id')
  @RequirePermission('products:manage')
  @ApiOperation({ summary: 'Update a unit of measure by ID' })
  @ApiParam({ name: 'id', description: 'Unit ID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        abbreviation: { type: 'string' },
        description: { type: 'string', nullable: true },
        color: { type: 'string' },
        sortOrder: { type: 'integer' },
        active: { type: 'boolean' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Unit updated.' })
  async update(@Param('id') id: string, @Body() body: Parameters<typeof updateUnit>[1]) {
    return updateUnit(id, body);
  }

  @Delete(':id')
  @RequirePermission('products:manage')
  @ApiOperation({ summary: 'Delete a unit (fails while products are still assigned to it)' })
  @ApiParam({ name: 'id', description: 'Unit ID' })
  @ApiResponse({ status: 200, schema: { example: { deleted: true } } })
  async remove(@Param('id') id: string) {
    return deleteUnit(id);
  }
}
