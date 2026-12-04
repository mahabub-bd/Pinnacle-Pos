import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requireAuth, requirePermission } from '@/lib/auth';
import { getStoreSettings, updateStoreSettings } from '@/lib/pos-service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requireAuth();
    return NextResponse.json(await getStoreSettings());
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    await requirePermission('settings:manage');
    const body = await readJson<Record<string, unknown>>(request);
    return NextResponse.json(await updateStoreSettings(body));
  } catch (err) {
    return handleApiError(err);
  }
}
