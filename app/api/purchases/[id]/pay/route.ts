import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requirePermission } from '@/lib/auth';
import { payPurchaseDue } from '@/lib/pos-service';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requirePermission('purchases:manage');
    const { id } = await context.params;
    const body = await readJson<Parameters<typeof payPurchaseDue>[1]>(request);
    return NextResponse.json(await payPurchaseDue(id, body));
  } catch (err) {
    return handleApiError(err);
  }
}
