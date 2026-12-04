import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requirePermission } from '@/lib/auth';
import { deleteCategory, updateCategory } from '@/lib/category-service';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requirePermission('products:manage');
    const { id } = await context.params;
    const body = await readJson<Parameters<typeof updateCategory>[1]>(request);
    return NextResponse.json(await updateCategory(id, body));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requirePermission('products:manage');
    const { id } = await context.params;
    return NextResponse.json(await deleteCategory(id));
  } catch (err) {
    return handleApiError(err);
  }
}
