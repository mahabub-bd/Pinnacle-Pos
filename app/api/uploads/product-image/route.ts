import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-helpers';
import { requirePermission } from '@/lib/auth';
import { AppError } from '@/lib/db';
import { getS3Status, uploadProductImage } from '@/lib/s3';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requirePermission('products:manage');
    return NextResponse.json(getS3Status());
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    await requirePermission('products:manage');
    const formData = await request.formData();
    const entry = formData.get('file');
    if (!(entry instanceof File) || entry.size === 0) {
      throw new AppError('Choose a non-empty image file to upload.', 400);
    }

    const buffer = Buffer.from(await entry.arrayBuffer());
    const result = await uploadProductImage({
      buffer,
      mimeType: entry.type || 'application/octet-stream',
      originalName: entry.name || 'product.jpg',
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
