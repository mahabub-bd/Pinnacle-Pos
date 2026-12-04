import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requireAuth, requirePermission } from '@/lib/auth';
import { getActiveShift, listShifts, openRegisterShift } from '@/lib/pos-service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requireAuth();
    const [activeShift, shifts] = await Promise.all([getActiveShift(), listShifts()]);
    return NextResponse.json({ activeShift, shifts });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    await requirePermission('shifts:manage');
    const body = await readJson<Parameters<typeof openRegisterShift>[0]>(request);
    return NextResponse.json(await openRegisterShift(body), { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
