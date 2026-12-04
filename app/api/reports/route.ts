import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-helpers';
import { requirePermission } from '@/lib/auth';
import { getComprehensiveReport } from '@/lib/report-service';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requirePermission('reports:view');
    const { searchParams } = new URL(request.url);
    return NextResponse.json(
      await getComprehensiveReport({
        from: searchParams.get('from') ?? undefined,
        to: searchParams.get('to') ?? undefined,
      }),
    );
  } catch (err) {
    return handleApiError(err);
  }
}
