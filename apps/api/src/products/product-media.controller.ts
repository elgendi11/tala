import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { Response } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { UploadProductMediaDto } from './dto/products.dto';

function resolveUploadDir(): string {
  const base = process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads');
  const dir = path.join(base, 'products');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const MIME_EXT_MAP: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

@ApiTags('Product Media')
@Controller('v1')
export class ProductMediaController {
  @ApiBearerAuth()
  @Post('products/upload-media')
  @RequirePermissions('products:edit')
  @ApiOperation({ summary: 'Upload compressed product image (JPG/PNG/WebP)' })
  uploadMedia(@Body() dto: UploadProductMediaDto) {
    const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(
      dto.dataUrl.trim()
    );
    if (!match) {
      throw new BadRequestException('Invalid image format. Only JPEG, PNG, and WebP images are allowed.');
    }

    const mime = match[1].toLowerCase();
    const ext = MIME_EXT_MAP[mime];
    if (!ext) {
      throw new BadRequestException('Unsupported image MIME type');
    }

    const buf = Buffer.from(match[2], 'base64');
    if (buf.length === 0 || buf.length > 550_000) {
      throw new BadRequestException('Image file must be non-empty and under 550 KB');
    }

    // Verify image header magic bytes
    const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    const isWebp = buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    if ((ext === 'jpg' && !isJpeg) || (ext === 'png' && !isPng) || (ext === 'webp' && !isWebp)) {
      throw new BadRequestException('Image content does not match declared file header');
    }

    const dir = resolveUploadDir();
    const fileName = `${crypto.randomUUID()}.${ext}`;
    fs.writeFileSync(path.join(dir, fileName), buf);

    return {
      url: `/api/v1/uploads/products/${fileName}`,
    };
  }

  @Public()
  @Get('uploads/products/:filename')
  @ApiOperation({ summary: 'Serve uploaded product image' })
  serveMedia(@Param('filename') filename: string, @Res() res: Response) {
    if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(filename)) {
      throw new BadRequestException('Invalid media filename');
    }
    const dir = resolveUploadDir();
    const fullPath = path.join(dir, filename);
    if (!fs.existsSync(fullPath)) {
      throw new NotFoundException('Product image not found');
    }

    const ext = path.extname(filename).toLowerCase();
    const contentType =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    return res.sendFile(fullPath);
  }
}
