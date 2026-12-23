import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { BannerPlacement } from '@prisma/client';
import { Request } from 'express';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { AdminWebsiteService } from './admin-website.service';
import {
  CreateBannerDto,
  CreateCollectionDto,
  CreateStoryGroupDto,
  CreateStoryItemDto,
  ReorderIdsDto,
  UpdateBannerDto,
  UpdateCollectionDto,
  UpdateStoryGroupDto,
  UpdateStoryItemDto,
  UpdateWebsiteSettingsDto,
  UpsertCategoryMetaDto,
  UpsertProductMetaDto,
} from './dto/website.dto';

@ApiTags('Website Management (ERP Admin)')
@ApiBearerAuth()
@Controller('v1/admin/website')
export class AdminWebsiteController {
  constructor(private readonly adminService: AdminWebsiteService) {}

  @Get('overview')
  @RequirePermissions('website:view')
  @ApiOperation({ summary: 'Get operational website CMS overview metrics' })
  getOverview(@CurrentUser() actor: AuthenticatedUser) {
    return this.adminService.getOverview(actor);
  }

  @Get('settings')
  @RequirePermissions('website:view')
  getSettings(@CurrentUser() actor: AuthenticatedUser) {
    return this.adminService.getSettings(actor);
  }

  @Patch('settings')
  @RequirePermissions('website:settings')
  updateSettings(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: UpdateWebsiteSettingsDto,
    @Req() req: Request
  ) {
    return this.adminService.updateSettings(actor, dto, req.ip);
  }

  @Get('banners')
  @RequirePermissions('website:view')
  listBanners(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('placement') placement?: BannerPlacement
  ) {
    return this.adminService.listBanners(actor, placement);
  }

  @Post('banners')
  @RequirePermissions('website:banners')
  createBanner(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateBannerDto,
    @Req() req: Request
  ) {
    return this.adminService.createBanner(actor, dto, req.ip);
  }

  @Patch('banners/reorder')
  @RequirePermissions('website:banners')
  reorderBanners(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: ReorderIdsDto,
    @Req() req: Request
  ) {
    return this.adminService.reorderBanners(actor, dto, req.ip);
  }

  @Patch('banners/:id')
  @RequirePermissions('website:banners')
  updateBanner(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBannerDto,
    @Req() req: Request
  ) {
    return this.adminService.updateBanner(actor, id, dto, req.ip);
  }

  @Delete('banners/:id')
  @RequirePermissions('website:banners')
  deleteBanner(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.adminService.deleteBanner(actor, id, req.ip);
  }

  @Get('story-groups')
  @RequirePermissions('website:view')
  listStoryGroups(@CurrentUser() actor: AuthenticatedUser) {
    return this.adminService.listStoryGroups(actor);
  }

  @Post('story-groups')
  @RequirePermissions('website:stories')
  createStoryGroup(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateStoryGroupDto,
    @Req() req: Request
  ) {
    return this.adminService.createStoryGroup(actor, dto, req.ip);
  }

  @Patch('story-groups/:id')
  @RequirePermissions('website:stories')
  updateStoryGroup(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStoryGroupDto,
    @Req() req: Request
  ) {
    return this.adminService.updateStoryGroup(actor, id, dto, req.ip);
  }

  @Post('story-groups/:groupId/items')
  @RequirePermissions('website:stories')
  createStoryItem(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Body() dto: CreateStoryItemDto,
    @Req() req: Request
  ) {
    return this.adminService.createStoryItem(actor, groupId, dto, req.ip);
  }

  @Patch('story-groups/:groupId/items/:itemId')
  @RequirePermissions('website:stories')
  updateStoryItem(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: UpdateStoryItemDto,
    @Req() req: Request
  ) {
    return this.adminService.updateStoryItem(actor, groupId, itemId, dto, req.ip);
  }

  @Delete('story-groups/:groupId/items/:itemId')
  @RequirePermissions('website:stories')
  deleteStoryItem(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Req() req: Request
  ) {
    return this.adminService.deleteStoryItem(actor, groupId, itemId, req.ip);
  }

  @Get('categories')
  @RequirePermissions('website:view')
  listCategories() {
    return this.adminService.listCategories();
  }

  @Patch('categories/:categoryId')
  @RequirePermissions('website:categories')
  upsertCategoryMeta(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
    @Body() dto: UpsertCategoryMetaDto,
    @Req() req: Request
  ) {
    return this.adminService.upsertCategoryMeta(actor, categoryId, dto, req.ip);
  }

  @Get('products')
  @RequirePermissions('website:view')
  listProducts() {
    return this.adminService.listProducts();
  }

  @Patch('products/:productId')
  @RequirePermissions('website:products')
  upsertProductMeta(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: UpsertProductMetaDto,
    @Req() req: Request
  ) {
    return this.adminService.upsertProductMeta(actor, productId, dto, req.ip);
  }

  @Get('collections')
  @RequirePermissions('website:view')
  listCollections(@CurrentUser() actor: AuthenticatedUser) {
    return this.adminService.listCollections(actor);
  }

  @Post('collections')
  @RequirePermissions('website:collections')
  createCollection(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateCollectionDto,
    @Req() req: Request
  ) {
    return this.adminService.createCollection(actor, dto, req.ip);
  }

  @Patch('collections/:id')
  @RequirePermissions('website:collections')
  updateCollection(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCollectionDto,
    @Req() req: Request
  ) {
    return this.adminService.updateCollection(actor, id, dto, req.ip);
  }

  @Post('preview-token')
  @RequirePermissions('website:publish')
  createPreviewToken(@CurrentUser() actor: AuthenticatedUser, @Req() req: Request) {
    return this.adminService.createPreviewToken(actor, req.ip);
  }
}
