import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requirePermission } from '@/lib/auth';
import { deleteExpenseCategory, updateExpenseCategory } from '@/lib/expense-category-service';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requirePermission('expenses:manage');
    const { id } = await context.params;
    const body = await readJson<Parameters<typeof updateExpenseCategory>[1]>(request);
    return NextResponse.json(await updateExpenseCategory(id, body));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requirePermission('expenses:manage');
    const { id } = await context.params;
    return NextResponse.json(await deleteExpenseCategory(id));
  } catch (err) {
    return handleApiError(err);
  }
}
