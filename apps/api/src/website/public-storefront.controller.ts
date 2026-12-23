import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import {
  PublicBannersQueryDto,
  PublicProductsQueryDto,
  PublicSearchQueryDto,
} from './dto/website.dto';
import { PublicStorefrontService } from './public-storefront.service';

@ApiTags('Public Storefront')
@Public()
@Throttle({ default: { limit: 60, ttl: 60000 } })
@Controller('v1/public/storefront')
export class PublicStorefrontController {
  constructor(private readonly storefrontService: PublicStorefrontService) {}

  @Get('homepage')
  @Header('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=30')
  @ApiOperation({ summary: 'Get published public storefront homepage payload' })
  getHomepage() {
    return this.storefrontService.getHomepage();
  }

  @Get('preview')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Preview draft/scheduled storefront using signed short-lived HMAC token' })
  previewHomepage(@Query('token') token: string) {
    return this.storefrontService.getHomepage(token);
  }

  @Get('banners')
  @Header('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=30')
  @ApiOperation({ summary: 'List active published hero or side banners' })
  getBanners(@Query() query: PublicBannersQueryDto) {
    return this.storefrontService.getBanners(query);
  }

  @Get('stories')
  @Header('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=30')
  @ApiOperation({ summary: 'List published Story groups and active Story items' })
  getStories() {
    return this.storefrontService.getStories();
  }

  @Get('categories')
  @Header('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=30')
  @ApiOperation({ summary: 'List visible public website categories' })
  getCategories() {
    return this.storefrontService.getCategories();
  }

  @Get('categories/:slug')
  @Header('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=30')
  @ApiOperation({ summary: 'Get visible category details and published products' })
  getCategoryBySlug(@Param('slug') slug: string, @Query() query: PublicProductsQueryDto) {
    return this.storefrontService.getCategoryBySlug(slug, query);
  }

  @Get('collections')
  @Header('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=30')
  @ApiOperation({ summary: 'List published editorial collections' })
  getCollections() {
    return this.storefrontService.getCollections();
  }

  @Get('collections/:slug')
  @Header('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=30')
  @ApiOperation({ summary: 'Get published collection and its published products' })
  getCollectionBySlug(@Param('slug') slug: string) {
    return this.storefrontService.getCollectionBySlug(slug);
  }

  @Get('products')
  @Header('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=30')
  @ApiOperation({ summary: 'List published products with safe public filters' })
  getProducts(@Query() query: PublicProductsQueryDto) {
    return this.storefrontService.getProducts(query);
  }

  @Get('products/:slug')
  @Header('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=30')
  @ApiOperation({ summary: 'Get published product details without private ERP fields' })
  getProductBySlug(@Param('slug') slug: string) {
    return this.storefrontService.getProductBySlug(slug);
  }

  @Get('search')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Search published public products, categories, and collections' })
  search(@Query() query: PublicSearchQueryDto) {
    return this.storefrontService.search(query);
  }

  @Get('settings')
  @Header('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=30')
  @ApiOperation({ summary: 'Get public website store metadata and SEO defaults' })
  getSettings() {
    return this.storefrontService.getSettings();
  }
}
