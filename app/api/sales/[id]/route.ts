import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-helpers';
import { requireAnyPermission } from '@/lib/auth';
import { getSaleById } from '@/lib/pos-service';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireAnyPermission(['sales:view', 'sales:return', 'pos:sell']);
    const { id } = await context.params;
    return NextResponse.json(await getSaleById(id));
  } catch (err) {
    return handleApiError(err);
  }
}
