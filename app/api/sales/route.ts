import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requireAnyPermission, requirePermission } from '@/lib/auth';
import { createPosSale, listSales } from '@/lib/pos-service';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireAnyPermission(['sales:view', 'sales:return', 'pos:sell']);
    const { searchParams } = new URL(request.url);
    return NextResponse.json(
      await listSales({
        search: searchParams.get('search') ?? undefined,
        status: searchParams.get('status') ?? undefined,
        customerId: searchParams.get('customerId') ?? undefined,
      }),
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    await requirePermission('pos:sell');
    const body = await readJson<Parameters<typeof createPosSale>[0]>(request);
    return NextResponse.json(await createPosSale(body), { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
