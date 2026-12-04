import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requireAuth } from '@/lib/auth';
import { changeOwnPassword } from '@/lib/user-service';

export const dynamic = 'force-dynamic';

export async function PATCH(request: Request) {
  try {
    const user = await requireAuth();
    const body = await readJson<{ currentPassword: string; newPassword: string }>(request);
    return NextResponse.json(await changeOwnPassword(user.id, body));
  } catch (err) {
    return handleApiError(err);
  }
}
