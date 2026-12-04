import {
  Controller,
  Get,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { RequirePermission } from '../common/auth.guard';
import { AppError } from '../domain/db';
import { getS3Status, MAX_IMAGE_BYTES, uploadProductImage } from '../domain/s3';

interface UploadedImageFile {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}

@Controller('uploads/product-image')
export class UploadsController {
  @Get()
  @RequirePermission('products:manage')
  getStatus() {
    return getS3Status();
  }

  @Post()
  @RequirePermission('products:manage')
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
