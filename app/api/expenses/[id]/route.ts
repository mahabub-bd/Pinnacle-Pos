import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-helpers';
import { requirePermission } from '@/lib/auth';
import { deleteExpense } from '@/lib/pos-service';

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requirePermission('expenses:manage');
    const { id } = await context.params;
    await deleteExpense(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
