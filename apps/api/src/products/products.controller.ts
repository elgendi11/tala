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
import { Request } from 'express';
import { ProductsService } from './products.service';
import { ProductVariantsService } from './product-variants.service';
import {
  AddProductImageDto,
  CreateProductDto,
  CreateProductVariantDto,
  ListProductsQueryDto,
  UpdateProductDto,
  UpdateProductVariantDto,
} from './dto/products.dto';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';

@ApiTags('Products')
@ApiBearerAuth()
@Controller('v1/products')
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly variantsService: ProductVariantsService
  ) {}

  @Get()
  @RequirePermissions('products:view')
  @ApiOperation({ summary: 'List products with search, filters, and pagination' })
  findAll(@CurrentUser() actor: AuthenticatedUser, @Query() query: ListProductsQueryDto) {
    return this.productsService.findAll(actor, query);
  }

  @Get(':id')
  @RequirePermissions('products:view')
  @ApiOperation({ summary: 'Get product details with variants, barcodes, and balances' })
  findOne(@CurrentUser() actor: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.productsService.findOne(actor, id);
  }

  @Post()
  @RequirePermissions('products:create')
  @ApiOperation({ summary: 'Create product with default variant, unique SKU & barcode' })
  create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateProductDto,
    @Req() req: Request
  ) {
    return this.productsService.create(actor, dto, req.ip);
  }

  @Patch(':id')
  @RequirePermissions('products:edit')
  @ApiOperation({ summary: 'Update product metadata and pricing defaults' })
  update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductDto,
    @Req() req: Request
  ) {
    return this.productsService.update(actor, id, dto, req.ip);
  }

  @Patch(':id/archive')
  @RequirePermissions('products:edit')
  @ApiOperation({ summary: 'Archive product without deleting historical records' })
  archive(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.productsService.archive(actor, id, req.ip);
  }

  @Post(':id/images')
  @RequirePermissions('products:edit')
  @ApiOperation({ summary: 'Attach image to product' })
  addImage(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AddProductImageDto) {
    return this.productsService.addImage(id, dto);
  }

  @Delete(':id/images/:imageId')
  @RequirePermissions('products:edit')
  @ApiOperation({ summary: 'Remove product image' })
  removeImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('imageId', ParseUUIDPipe) imageId: string
  ) {
    return this.productsService.removeImage(id, imageId);
  }

  @Post(':id/variants')
  @RequirePermissions('products:create')
  @ApiOperation({ summary: 'Add product variant with unique SKU and barcode' })
  createVariant(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateProductVariantDto,
    @Req() req: Request
  ) {
    return this.variantsService.createVariant(actor, id, dto, req.ip);
  }

  @Patch(':id/variants/:variantId')
  @RequirePermissions('products:edit')
  @ApiOperation({ summary: 'Update product variant details and price overrides' })
  updateVariant(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: UpdateProductVariantDto,
    @Req() req: Request
  ) {
    return this.variantsService.updateVariant(actor, id, variantId, dto, req.ip);
  }
}

