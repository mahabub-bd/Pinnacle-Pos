import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requireAnyPermission, requirePermission } from '@/lib/auth';
import {
  createChartAccount,
  listAllChartAccounts,
  listChartAccountsPaginated,
} from '@/lib/accounting';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const pageParam = searchParams.get('page');
    if (pageParam === null) {
      await requireAnyPermission([
        'accounts:view',
        'accounts:manage',
        'pos:sell',
        'sales:view',
        'sales:return',
        'purchases:manage',
        'expenses:manage',
      ]);
      return NextResponse.json(await listAllChartAccounts());
    }
    await requireAnyPermission(['accounts:view', 'accounts:manage']);
    return NextResponse.json(
      await listChartAccountsPaginated({
        search: searchParams.get('search') ?? undefined,
        type: searchParams.get('type') ?? undefined,
        page: Number(pageParam) || 1,
      }),
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    await requirePermission('accounts:manage');
    const body = await readJson<Parameters<typeof createChartAccount>[0]>(request);
    return NextResponse.json(await createChartAccount(body), { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
