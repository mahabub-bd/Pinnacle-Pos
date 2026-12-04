import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requireAnyPermission } from '@/lib/auth';
import { createCustomer, listCustomers } from '@/lib/pos-service';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireAnyPermission(['customers:manage', 'pos:sell', 'sales:view']);
    const { searchParams } = new URL(request.url);
    return NextResponse.json(await listCustomers(searchParams.get('search') ?? undefined));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    await requireAnyPermission(['customers:manage', 'pos:sell']);
    const body = await readJson<Parameters<typeof createCustomer>[0]>(request);
    return NextResponse.json(await createCustomer(body), { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
