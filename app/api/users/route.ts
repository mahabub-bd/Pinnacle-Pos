import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requireAnyPermission, requirePermission } from '@/lib/auth';
import { createUser, listUsers } from '@/lib/user-service';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireAnyPermission(['users:view', 'users:manage']);
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get('status');
    const status =
      statusParam === 'active' || statusParam === 'inactive' ? statusParam : 'all';

    return NextResponse.json(
      await listUsers({
        search: searchParams.get('search') ?? undefined,
        roleId: searchParams.get('roleId') ?? undefined,
        status,
      }),
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    await requirePermission('users:manage');
    const body = await readJson<Parameters<typeof createUser>[0]>(request);
    return NextResponse.json(await createUser(body), { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
