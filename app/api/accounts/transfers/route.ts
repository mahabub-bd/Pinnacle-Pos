import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requirePermission } from '@/lib/auth';
import { createFundsTransfer } from '@/lib/accounting';

export async function POST(request: Request) {
  try {
    await requirePermission('accounts:manage');
    const body = await readJson<Parameters<typeof createFundsTransfer>[0]>(request);
    return NextResponse.json(await createFundsTransfer(body), { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
