import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requirePermission } from '@/lib/auth';
import { createOpeningBalance } from '@/lib/accounting';

export async function POST(request: Request) {
  try {
    await requirePermission('accounts:manage');
    const body = await readJson<Parameters<typeof createOpeningBalance>[0]>(request);
    return NextResponse.json(await createOpeningBalance(body), { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
