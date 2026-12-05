import {
  Controller,
  Get,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuditEvent } from '../common/audit.decorator';
import { RequirePermission } from '../common/auth.guard';
import { SESSION_COOKIE_NAME } from '../domain/auth';
import { AppError } from '../domain/db';
import { getS3Status, MAX_IMAGE_BYTES, uploadProductImage, uploadStoreLogo } from '../domain/s3';

interface UploadedImageFile {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}

@ApiTags('Uploads')
@ApiCookieAuth(SESSION_COOKIE_NAME)
@Controller('uploads/product-image')
export class UploadsController {
  @Get()
  @RequirePermission('products:manage')
  @ApiOperation({ summary: 'Check product image storage configuration (AWS S3 vs. local fallback)' })
  @ApiResponse({ status: 200, description: 'Storage provider status.' })
  getStatus() {
    return getS3Status();
  }

  @Post()
  @RequirePermission('products:manage')
  @AuditEvent({
    action: 'IMAGE_UPLOAD',
    module: 'PRODUCTS',
    entityType: 'ProductImage',
    getEntityLabel: ({ response }) => {
      const r = response as { url?: string; key?: string } | undefined;
      return r?.key ?? r?.url ?? null;
    },
    getSummary: ({ response }) => {
      const r = response as { url?: string; storage?: string } | undefined;
      return r?.url
        ? `Uploaded product image (${r.storage ?? 'storage'}): ${r.url}`
        : 'Uploaded product image';
    },
  })
  @ApiOperation({ summary: 'Upload a product image (JPEG, PNG, WebP, or GIF)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Product image file',
        },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Image uploaded and public URL returned.' })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_IMAGE_BYTES + 1024 * 1024,
      },
    }),
  )
  async upload(@UploadedFile() file: UploadedImageFile | undefined) {
    if (!file || !file.buffer || file.size === 0) {
      throw new AppError('Choose a non-empty image file to upload.', 400);
    }

    return uploadProductImage({
      buffer: file.buffer,
      mimeType: file.mimetype || 'application/octet-stream',
      originalName: file.originalname || 'product.jpg',
    });
  }
}

@ApiTags('Uploads')
@ApiCookieAuth(SESSION_COOKIE_NAME)
@Controller('uploads/store-logo')
export class StoreLogoUploadsController {
  @Get()
  @RequirePermission('settings:manage')
  @ApiOperation({ summary: 'Check store logo storage configuration (AWS S3 vs. local fallback)' })
  @ApiResponse({ status: 200, description: 'Storage provider status.' })
  getStatus() {
    return getS3Status();
  }

  @Post()
  @RequirePermission('settings:manage')
  @AuditEvent({
    action: 'LOGO_UPLOAD',
    module: 'SETTINGS',
    entityType: 'StoreLogo',
    getEntityLabel: ({ response }) => {
      const r = response as { url?: string; key?: string } | undefined;
      return r?.key ?? r?.url ?? null;
    },
    getSummary: ({ response }) => {
      const r = response as { url?: string; storage?: string } | undefined;
      return r?.url ? `Uploaded store logo (${r.storage ?? 'storage'}): ${r.url}` : 'Uploaded store logo';
    },
  })
  @ApiOperation({
    summary: 'Upload a store logo (JPEG, PNG, WebP, GIF, or AVIF)',
    description:
      'Requires `settings:manage`. Returns a public URL; save it to the settings `logoUrl` field to apply it.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Logo image file (max 5 MB)',
        },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Logo uploaded and public URL returned.' })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_IMAGE_BYTES + 1024 * 1024,
      },
    }),
  )
  async upload(@UploadedFile() file: UploadedImageFile | undefined) {
    if (!file || !file.buffer || file.size === 0) {
      throw new AppError('Choose a non-empty image file to upload.', 400);
    }

    return uploadStoreLogo({
      buffer: file.buffer,
      mimeType: file.mimetype || 'application/octet-stream',
      originalName: file.originalname || 'logo.png',
    });
  }
}
