import { Module } from '@nestjs/common';
import { AdminWebsiteController } from './admin-website.controller';
import { AdminWebsiteService } from './admin-website.service';
import { PublicStorefrontController } from './public-storefront.controller';
import { PublicStorefrontService } from './public-storefront.service';
import { WebsiteMediaController } from './website-media.controller';
import { WebsiteRevalidationService } from './website-revalidation.service';

@Module({
  controllers: [
    PublicStorefrontController,
    AdminWebsiteController,
    WebsiteMediaController,
  ],
  providers: [
    PublicStorefrontService,
    AdminWebsiteService,
    WebsiteRevalidationService,
  ],
  exports: [PublicStorefrontService, AdminWebsiteService],
})
export class WebsiteModule {}
