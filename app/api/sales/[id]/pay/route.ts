import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requirePermission } from '@/lib/auth';
import { collectSaleDuePayment } from '@/lib/pos-service';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requirePermission('sales:return');
    const { id } = await context.params;
    const body = await readJson<Parameters<typeof collectSaleDuePayment>[1]>(request);
    return NextResponse.json(await collectSaleDuePayment(id, body));
  } catch (err) {
    return handleApiError(err);
  }
}
