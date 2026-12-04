import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requirePermission } from '@/lib/auth';
import { updateChartAccount } from '@/lib/accounting';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requirePermission('accounts:manage');
    const { id } = await context.params;
    const body = await readJson<Parameters<typeof updateChartAccount>[1]>(request);
    return NextResponse.json(await updateChartAccount(id, body));
  } catch (err) {
    return handleApiError(err);
  }
}
