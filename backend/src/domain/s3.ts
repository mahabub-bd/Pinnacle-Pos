import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PutObjectCommand, S3Client, type ObjectCannedACL } from '@aws-sdk/client-s3';
import { AppError } from './db';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
};

export interface S3StorageStatus {
  storage: 's3' | 'local';
  configured: boolean;
  bucket: string | null;
  region: string | null;
  prefix: string;
  hasCustomEndpoint: boolean;
  publicBaseUrl: string | null;
}

export interface UploadedImageResult {
  url: string;
  key: string;
  storage: 's3' | 'local';
  bucket: string | null;
}

function getEnv(name: string): string {
  return process.env[name]?.trim() ?? '';
}

export function isS3Configured(): boolean {
  return Boolean(
    getEnv('AWS_REGION') &&
      getEnv('AWS_ACCESS_KEY_ID') &&
      getEnv('AWS_SECRET_ACCESS_KEY') &&
      getEnv('AWS_S3_BUCKET'),
  );
}

export function getS3Status(): S3StorageStatus {
  const configured = isS3Configured();
  const prefix = getEnv('AWS_S3_PREFIX').replace(/^\/+|\/+$/g, '') || 'products';
  const publicUrl = getEnv('AWS_S3_PUBLIC_URL').replace(/\/+$/, '') || null;

  return {
    storage: configured ? 's3' : 'local',
    configured,
    bucket: configured ? getEnv('AWS_S3_BUCKET') : null,
    region: configured ? getEnv('AWS_REGION') : null,
    prefix,
    hasCustomEndpoint: Boolean(getEnv('AWS_S3_ENDPOINT')),
    publicBaseUrl: publicUrl,
  };
}

function buildPublicS3Url(key: string): string {
  const publicBase = getEnv('AWS_S3_PUBLIC_URL').replace(/\/+$/, '');
  if (publicBase) {
    return `${publicBase}/${key}`;
  }
  const bucket = getEnv('AWS_S3_BUCKET');
  const region = getEnv('AWS_REGION');
  const endpoint = getEnv('AWS_S3_ENDPOINT').replace(/\/+$/, '');
  if (endpoint) {
    return `${endpoint}/${bucket}/${key}`;
  }
  return `https://${bucket}.s3.${region}.amazonaws.com/${key}`;
}

/** Which image slot an upload belongs to; decides the S3 prefix and local subfolder. */
export type ImageKind = 'product' | 'logo';

const IMAGE_KIND_CONFIG: Record<
  ImageKind,
  { s3Prefix: string | null; localSubdir: string; fallbackBase: string }
> = {
  // A null s3Prefix means "use AWS_S3_PREFIX (default products)".
  product: { s3Prefix: null, localSubdir: 'products', fallbackBase: 'product' },
  logo: { s3Prefix: 'branding', localSubdir: 'branding', fallbackBase: 'logo' },
};

export async function uploadImage(
  params: {
    buffer: Buffer;
    mimeType: string;
    originalName: string;
  },
  kind: ImageKind,
): Promise<UploadedImageResult> {
  const config = IMAGE_KIND_CONFIG[kind];
  const normalizedMime = params.mimeType.trim().toLowerCase();
  const ext = ALLOWED_MIME_TO_EXT[normalizedMime];
  if (!ext) {
    throw new AppError(
      'Unsupported image format. Upload a JPEG, PNG, WebP, GIF, or AVIF image.',
      400,
    );
  }
  if (params.buffer.byteLength === 0) {
    throw new AppError('Uploaded file is empty.', 400);
  }
  if (params.buffer.byteLength > MAX_IMAGE_BYTES) {
    throw new AppError('Image exceeds maximum size limit of 5 MB.', 400);
  }

  const baseName = path
    .basename(
      params.originalName || config.fallbackBase,
      path.extname(params.originalName || ''),
    )
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

  const filename = `${baseName || config.fallbackBase}-${randomUUID().slice(0, 8)}.${ext}`;
  const contentType = normalizedMime === 'image/jpg' ? 'image/jpeg' : normalizedMime;

  if (isS3Configured()) {
    const region = getEnv('AWS_REGION');
    const bucket = getEnv('AWS_S3_BUCKET');
    const endpoint = getEnv('AWS_S3_ENDPOINT');
    const prefix = config.s3Prefix
      ? config.s3Prefix
      : getEnv('AWS_S3_PREFIX').replace(/^\/+|\/+$/g, '') || 'products';
    const acl = getEnv('AWS_S3_ACL') as ObjectCannedACL | '';

    const now = new Date();
    const year = String(now.getUTCFullYear());
    const month = String(now.getUTCMonth() + 1).padStart(2, '0');
    const key = `${prefix}/${year}/${month}/${filename}`;

    const client = new S3Client({
      region,
      credentials: {
        accessKeyId: getEnv('AWS_ACCESS_KEY_ID'),
        secretAccessKey: getEnv('AWS_SECRET_ACCESS_KEY'),
      },
      ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
    });

    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: params.buffer,
        ContentType: contentType,
        CacheControl: 'public, max-age=31536000, immutable',
        ...(acl ? { ACL: acl } : {}),
      }),
    );

    return {
      url: buildPublicS3Url(key),
      key,
      storage: 's3',
      bucket,
    };
  }

  // Local dev fallback when AWS S3 env variables are not yet configured
  const uploadDir = path.join(process.cwd(), 'public', 'uploads', config.localSubdir);
  await mkdir(uploadDir, { recursive: true });
  const targetPath = path.join(uploadDir, filename);
  await writeFile(targetPath, params.buffer);

  const publicBackend = getEnv('BACKEND_PUBLIC_URL').replace(/\/+$/, '');
  const relativeUrl = `/uploads/${config.localSubdir}/${filename}`;

  return {
    url: publicBackend ? `${publicBackend}${relativeUrl}` : relativeUrl,
    key: filename,
    storage: 'local',
    bucket: null,
  };
}

export async function uploadProductImage(params: {
  buffer: Buffer;
  mimeType: string;
  originalName: string;
}): Promise<UploadedImageResult> {
  return uploadImage(params, 'product');
}

export async function uploadStoreLogo(params: {
  buffer: Buffer;
  mimeType: string;
  originalName: string;
}): Promise<UploadedImageResult> {
  return uploadImage(params, 'logo');
}
