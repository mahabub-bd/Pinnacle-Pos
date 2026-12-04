import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requirePermission } from '@/lib/auth';
import { adjustProductStock } from '@/lib/pos-service';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requirePermission('products:manage');
    const { id } = await context.params;
    const body = await readJson<{ qtyDelta: number; reason: string }>(request);
    return NextResponse.json(
      await adjustProductStock({ productId: id, qtyDelta: body.qtyDelta, reason: body.reason }),
    );
  } catch (err) {
    return handleApiError(err);
  }
}
