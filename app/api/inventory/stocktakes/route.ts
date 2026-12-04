import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requireAnyPermission, requirePermission } from '@/lib/auth';
import { createStocktake, listStocktakes } from '@/lib/inventory-service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requireAnyPermission(['products:view', 'products:manage']);
    return NextResponse.json(await listStocktakes());
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission('products:manage');
    const body = await readJson<{
      categoryScope?: string;
      notes?: string;
      counts: Array<{ productId: string; countedQty: number }>;
    }>(request);
    return NextResponse.json(
      await createStocktake({
        categoryScope: body.categoryScope,
        conductedBy: actor.fullName,
        notes: body.notes,
        counts: body.counts,
      }),
      { status: 201 },
    );
  } catch (err) {
    return handleApiError(err);
  }
}
