import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-helpers';
import { requirePermission } from '@/lib/auth';
import { getDashboardSummary } from '@/lib/pos-service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requirePermission('dashboard:view');
    return NextResponse.json(await getDashboardSummary());
  } catch (err) {
    return handleApiError(err);
  }
}
