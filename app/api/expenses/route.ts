import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requirePermission } from '@/lib/auth';
import { createExpense, listExpenses } from '@/lib/pos-service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requirePermission('expenses:manage');
    return NextResponse.json(await listExpenses());
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    await requirePermission('expenses:manage');
    const body = await readJson<Parameters<typeof createExpense>[0]>(request);
    return NextResponse.json(await createExpense(body), { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
