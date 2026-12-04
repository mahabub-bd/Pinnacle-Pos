import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requireAnyPermission, requirePermission } from '@/lib/auth';
import { createCategory, listCategories } from '@/lib/category-service';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireAnyPermission(['products:view', 'products:manage', 'pos:sell', 'purchases:manage']);
    const { searchParams } = new URL(request.url);
    return NextResponse.json(
      await listCategories({
        search: searchParams.get('search') ?? undefined,
        activeOnly: searchParams.get('activeOnly') === 'true',
        parentId: searchParams.get('parentId') ?? undefined,
      }),
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    await requirePermission('products:manage');
    const body = await readJson<Parameters<typeof createCategory>[0]>(request);
    return NextResponse.json(await createCategory(body), { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
