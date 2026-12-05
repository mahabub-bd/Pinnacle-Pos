import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuditEvent } from '../common/audit.decorator';
import { RequireAnyPermission, RequirePermission } from '../common/auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { formatAuditMinor } from '../domain/audit-service';
import { SESSION_COOKIE_NAME } from '../domain/auth';
import {
  createStocktake,
  getInventoryOverview,
  listStockMovements,
  listStocktakes,
} from '../domain/inventory-service';
import type { StockMovementType, Stocktake, UserAccount } from '../domain/types';

@ApiTags('Inventory')
@ApiCookieAuth(SESSION_COOKIE_NAME)
@Controller('inventory')
export class InventoryController {
  @Get()
  @RequireAnyPermission(['products:view', 'products:manage'])
  @ApiOperation({
    summary: 'Get inventory valuation and low-stock overview',
    description:
      'Includes `stockPage`, a server-paginated slice of products for the Stock tab, filtered by search/category/stock.',
  })
  @ApiQuery({ name: 'search', required: false, description: 'Search Stock tab by name, SKU, barcode, or category' })
  @ApiQuery({ name: 'category', required: false, description: 'Stock tab category filter (or ALL)' })
  @ApiQuery({
    name: 'stock',
    required: false,
    enum: ['ALL', 'IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK'],
    description: 'Stock tab status filter',
  })
  @ApiQuery({ name: 'page', required: false, type: Number, description: '1-based page number for the Stock tab' })
  @ApiQuery({ name: 'limit', required: false, type: Number, description: 'Rows per page (default 25, max 200)' })
  @ApiResponse({ status: 200, description: 'Inventory overview payload.' })
  async overview(
    @Query('search') search?: string,
    @Query('category') category?: string,
    @Query('stock') stock?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return getInventoryOverview({
      search: search ?? undefined,
      category: category ?? undefined,
      stock: stock ?? undefined,
      page: page !== undefined ? Number(page) : undefined,
      limit: limit !== undefined ? Number(limit) : undefined,
    });
  }

  @Get('movements')
  @RequireAnyPermission(['products:view', 'products:manage'])
  @ApiOperation({ summary: 'List stock movement ledger entries' })
  @ApiQuery({ name: 'productId', required: false, description: 'Filter by product ID' })
  @ApiQuery({
    name: 'type',
    required: false,
    enum: ['ALL', 'PURCHASE', 'SALE', 'ADJUSTMENT'],
    description: 'Movement type filter',
  })
  @ApiQuery({ name: 'limit', required: false, type: Number, description: 'Maximum rows to return' })
  @ApiResponse({ status: 200, description: 'Array of stock movements.' })
  async movements(
    @Query('productId') productId?: string,
    @Query('type') typeParam?: string,
    @Query('limit') limitParam?: string,
  ) {
    const type: StockMovementType | 'ALL' =
      typeParam === 'PURCHASE' || typeParam === 'SALE' || typeParam === 'ADJUSTMENT'
        ? typeParam
        : 'ALL';

    return listStockMovements({
      productId: productId ?? undefined,
      type,
      limit: limitParam ? Number(limitParam) : undefined,
    });
  }

  @Get('stocktakes')
  @RequireAnyPermission(['products:view', 'products:manage'])
  @ApiOperation({ summary: 'List completed physical stocktakes' })
  @ApiResponse({ status: 200, description: 'Array of stocktake records.' })
  async stocktakes() {
    return listStocktakes();
  }

  @Post('stocktakes')
  @RequirePermission('products:manage')
  @AuditEvent({
    action: 'STOCKTAKE_CREATE',
    module: 'INVENTORY',
    entityType: 'Stocktake',
    getEntityId: ({ response }) => (response as Stocktake | undefined)?.id ?? null,
    getEntityLabel: ({ response }) => (response as Stocktake | undefined)?.stocktakeNo ?? null,
    getSummary: ({ response }) => {
      const st = response as Stocktake | undefined;
      if (!st) return 'Submitted physical stocktake';
      return `Completed stocktake ${st.stocktakeNo} (${st.itemsCounted} items, ${st.varianceItems} variances, net value ${formatAuditMinor(st.netValueVarianceMinor)})`;
    },
  })
  @ApiOperation({ summary: 'Submit a physical stocktake and reconcile variances' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['counts'],
      properties: {
        categoryScope: { type: 'string', example: 'ALL' },
        notes: { type: 'string', example: 'End-of-month physical count' },
        counts: {
          type: 'array',
          items: {
            type: 'object',
            required: ['productId', 'countedQty'],
            properties: {
              productId: { type: 'string' },
              countedQty: { type: 'integer', minimum: 0 },
            },
          },
        },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Stocktake recorded and stock variances applied.' })
  async createStocktake(
    @CurrentUser() actor: UserAccount,
    @Body()
    body: {
      categoryScope?: string;
      notes?: string;
      counts: Array<{ productId: string; countedQty: number }>;
    },
  ) {
    return createStocktake({
      categoryScope: body.categoryScope,
      conductedBy: actor.fullName,
      notes: body.notes,
      counts: body.counts,
    });
  }
}
