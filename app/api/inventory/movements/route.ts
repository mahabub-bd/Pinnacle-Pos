import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-helpers';
import { requireAnyPermission } from '@/lib/auth';
import { listStockMovements } from '@/lib/inventory-service';
import type { StockMovementType } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireAnyPermission(['products:view', 'products:manage']);
    const { searchParams } = new URL(request.url);
    const typeParam = searchParams.get('type');
    const type: StockMovementType | 'ALL' =
      typeParam === 'PURCHASE' || typeParam === 'SALE' || typeParam === 'ADJUSTMENT'
        ? typeParam
        : 'ALL';
    const limitParam = searchParams.get('limit');
    return NextResponse.json(
      await listStockMovements({
        productId: searchParams.get('productId') ?? undefined,
        type,
        limit: limitParam ? Number(limitParam) : undefined,
      }),
    );
  } catch (err) {
    return handleApiError(err);
  }
}
