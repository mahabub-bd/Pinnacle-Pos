import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requirePermission } from '@/lib/auth';
import { updateProduct } from '@/lib/pos-service';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requirePermission('products:manage');
    const { id } = await context.params;
    const body = await readJson<Parameters<typeof updateProduct>[1]>(request);
    return NextResponse.json(await updateProduct(id, body));
  } catch (err) {
    return handleApiError(err);
  }
}
