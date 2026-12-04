import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requireAnyPermission, requirePermission } from '@/lib/auth';
import { adjustCustomerPoints, getCustomerPointsDetail } from '@/lib/loyalty-service';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireAnyPermission(['customers:manage', 'pos:sell', 'sales:view']);
    const { id } = await context.params;
    return NextResponse.json(await getCustomerPointsDetail(id));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requirePermission('customers:manage');
    const { id } = await context.params;
    const body = await readJson<{ pointsDelta: number; note: string }>(request);
    return NextResponse.json(
      await adjustCustomerPoints({
        customerId: id,
        pointsDelta: body.pointsDelta,
        note: body.note,
        actorName: actor.fullName,
      }),
      { status: 201 },
    );
  } catch (err) {
    return handleApiError(err);
  }
}
