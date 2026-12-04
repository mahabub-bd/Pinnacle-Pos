import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requireAnyPermission, requirePermission } from '@/lib/auth';
import { createProduct, listProducts } from '@/lib/pos-service';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireAnyPermission(['products:view', 'products:manage', 'pos:sell', 'purchases:manage']);
    const { searchParams } = new URL(request.url);
    const products = await listProducts({
      search: searchParams.get('search') ?? undefined,
      category: searchParams.get('category') ?? undefined,
      subcategory: searchParams.get('subcategory') ?? undefined,
      activeOnly: searchParams.get('activeOnly') === 'true',
    });
    return NextResponse.json(products);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    await requirePermission('products:manage');
    const body = await readJson<Parameters<typeof createProduct>[0]>(request);
    return NextResponse.json(await createProduct(body), { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
