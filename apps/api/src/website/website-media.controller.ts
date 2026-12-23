import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import * as crypto from 'crypto';
import { Response } from 'express';
import * as fs from 'fs';
import * as path from 'path';
import { Public } from '../auth/decorators/public.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import {
  ALLOWED_MEDIA_FOLDERS,
  verifyWebsiteMediaBuffer,
  WebsiteMediaFolder,
} from './website-security.util';

interface UploadedMultipartFile {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
  size: number;
}

function resolveWebsiteUploadDir(folder: WebsiteMediaFolder): string {
  const base = process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads');
  const dir = path.join(base, 'website', folder);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

@ApiTags('Website Media')
@Controller('v1')
export class WebsiteMediaController {
  @ApiBearerAuth()
  @Post('admin/website/media/upload')
  @RequirePermissions('website:edit')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload validated website image (<=5MB) or story video (<=15MB)' })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 15 * 1024 * 1024, files: 1 },
    })
  )
  uploadWebsiteMedia(
    @UploadedFile() file: UploadedMultipartFile | undefined,
    @Query('folder') folderParam = 'banners'
  ) {
    if (!ALLOWED_MEDIA_FOLDERS.includes(folderParam as WebsiteMediaFolder)) {
      throw new BadRequestException('Invalid media folder');
    }
    if (!file || !file.buffer) {
      throw new BadRequestException('Multipart file field "file" is required');
    }

    const folder = folderParam as WebsiteMediaFolder;
    const verified = verifyWebsiteMediaBuffer(file.buffer, file.mimetype);
    const dir = resolveWebsiteUploadDir(folder);
    const fileName = `${crypto.randomUUID()}.${verified.ext}`;
    fs.writeFileSync(path.join(dir, fileName), file.buffer);

    return {
      url: `/api/v1/uploads/website/${folder}/${fileName}`,
      mediaType: verified.mediaType,
      mimeType: verified.mimeType,
      sizeBytes: file.buffer.length,
    };
  }

  @Public()
  @Get('uploads/website/:folder/:filename')
  @ApiOperation({ summary: 'Serve public website media safely across storefront origin' })
  serveWebsiteMedia(
    @Param('folder') folder: string,
    @Param('filename') filename: string,
    @Res() res: Response
  ) {
    if (!ALLOWED_MEDIA_FOLDERS.includes(folder as WebsiteMediaFolder)) {
      throw new BadRequestException('Invalid media folder');
    }
    if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp|avif|mp4|webm)$/.test(filename)) {
      throw new BadRequestException('Invalid media filename');
    }

    const dir = resolveWebsiteUploadDir(folder as WebsiteMediaFolder);
    const fullPath = path.join(dir, filename);
    const resolvedDir = path.resolve(dir);
    const resolvedFull = path.resolve(fullPath);
    if (!resolvedFull.startsWith(resolvedDir + path.sep)) {
      throw new BadRequestException('Invalid media path');
    }
    if (!fs.existsSync(resolvedFull)) {
      throw new NotFoundException('Media file not found');
    }

    const ext = path.extname(filename).toLowerCase();
    res.setHeader('Content-Type', MIME_BY_EXT[ext] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    return res.sendFile(resolvedFull);
  }
}
