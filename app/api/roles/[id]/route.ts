import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requirePermission } from '@/lib/auth';
import { deleteRole, updateRole } from '@/lib/user-service';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requirePermission('users:manage');
    const { id } = await context.params;
    const body = await readJson<Parameters<typeof updateRole>[1]>(request);
    return NextResponse.json(await updateRole(id, body));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requirePermission('users:manage');
    const { id } = await context.params;
    return NextResponse.json(await deleteRole(id));
  } catch (err) {
    return handleApiError(err);
  }
}
