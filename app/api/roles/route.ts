import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requireAnyPermission, requirePermission } from '@/lib/auth';
import { createRole, listRoles } from '@/lib/user-service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requireAnyPermission(['users:view', 'users:manage']);
    return NextResponse.json(await listRoles());
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    await requirePermission('users:manage');
    const body = await readJson<Parameters<typeof createRole>[0]>(request);
    return NextResponse.json(await createRole(body), { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
