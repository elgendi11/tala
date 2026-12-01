import { Module } from '@nestjs/common';
import { ProductsController } from './products.controller';
import { ProductMediaController } from './product-media.controller';
import { OffersController } from './offers.controller';
import { ProductsService } from './products.service';
import { ProductVariantsService } from './product-variants.service';
import { OffersService } from './offers.service';

@Module({
  controllers: [ProductMediaController, OffersController, ProductsController],
  providers: [ProductsService, ProductVariantsService, OffersService],
  exports: [ProductsService, ProductVariantsService, OffersService],
})
export class ProductsModule {}

