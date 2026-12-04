import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { RequireAnyPermission, RequirePermission } from '../common/auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import {
  createStocktake,
  getInventoryOverview,
  listStockMovements,
  listStocktakes,
} from '../domain/inventory-service';
import type { StockMovementType, UserAccount } from '../domain/types';

@Controller('inventory')
export class InventoryController {
  @Get()
  @RequireAnyPermission(['products:view', 'products:manage'])
  async overview() {
    return getInventoryOverview();
  }

  @Get('movements')
  @RequireAnyPermission(['products:view', 'products:manage'])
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
  async stocktakes() {
    return listStocktakes();
  }

  @Post('stocktakes')
  @RequirePermission('products:manage')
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
