import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requirePermission } from '@/lib/auth';
import { createSaleReturn } from '@/lib/pos-service';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requirePermission('sales:return');
    const { id } = await context.params;
    const body = await readJson<Parameters<typeof createSaleReturn>[1]>(request);
    return NextResponse.json(await createSaleReturn(id, body));
  } catch (err) {
    return handleApiError(err);
  }
}
