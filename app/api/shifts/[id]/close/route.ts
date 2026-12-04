import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import { requirePermission } from '@/lib/auth';
import { closeRegisterShift } from '@/lib/pos-service';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requirePermission('shifts:manage');
    const { id } = await context.params;
    const body = await readJson<Parameters<typeof closeRegisterShift>[1]>(request);
    return NextResponse.json(await closeRegisterShift(id, body));
  } catch (err) {
    return handleApiError(err);
  }
}
