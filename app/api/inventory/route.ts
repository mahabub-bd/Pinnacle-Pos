import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-helpers';
import { requireAnyPermission } from '@/lib/auth';
import { getInventoryOverview } from '@/lib/inventory-service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requireAnyPermission(['products:view', 'products:manage']);
    return NextResponse.json(await getInventoryOverview());
  } catch (err) {
    return handleApiError(err);
  }
}
