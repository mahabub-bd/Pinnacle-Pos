import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requirePermission } from '@/lib/auth';
import { createExpenseCategory, listExpenseCategories } from '@/lib/expense-category-service';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requirePermission('expenses:manage');
    const { searchParams } = new URL(request.url);
    return NextResponse.json(
      await listExpenseCategories({
        search: searchParams.get('search') ?? undefined,
        activeOnly: searchParams.get('activeOnly') === 'true',
      }),
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    await requirePermission('expenses:manage');
    const body = await readJson<Parameters<typeof createExpenseCategory>[0]>(request);
    return NextResponse.json(await createExpenseCategory(body), { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
