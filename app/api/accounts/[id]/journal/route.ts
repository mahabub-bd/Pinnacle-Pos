import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-helpers';
import { requireAnyPermission } from '@/lib/auth';
import { getAccountJournal } from '@/lib/accounting';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireAnyPermission(['accounts:view', 'accounts:manage']);
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const page = searchParams.get('page');
    return NextResponse.json(await getAccountJournal(id, page ? Number(page) : undefined));
  } catch (err) {
    return handleApiError(err);
  }
}
