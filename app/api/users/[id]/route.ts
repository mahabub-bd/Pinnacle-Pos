import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requirePermission } from '@/lib/auth';
import { deleteUser, updateUser } from '@/lib/user-service';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requirePermission('users:manage');
    const { id } = await context.params;
    const body = await readJson<Parameters<typeof updateUser>[1]>(request);
    return NextResponse.json(await updateUser(id, body, actor.id));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requirePermission('users:manage');
    const { id } = await context.params;
    return NextResponse.json(await deleteUser(id, actor.id));
  } catch (err) {
    return handleApiError(err);
  }
}
