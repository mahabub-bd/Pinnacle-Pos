import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requirePermission } from '@/lib/auth';
import { createSupplier, listSuppliers } from '@/lib/pos-service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requirePermission('purchases:manage');
    return NextResponse.json(await listSuppliers());
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    await requirePermission('purchases:manage');
    const body = await readJson<Parameters<typeof createSupplier>[0]>(request);
    return NextResponse.json(await createSupplier(body), { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
