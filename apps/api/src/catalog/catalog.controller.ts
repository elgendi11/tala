import {
  Body,
  Controller,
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
import { CatalogService } from './catalog.service';
import {
  CreateBrandDto,
  CreateCategoryDto,
  ListCategoriesQueryDto,
  UpdateCategoryDto,
} from './dto/catalog.dto';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';

@ApiTags('Catalog')
@ApiBearerAuth()
@Controller('v1')
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get('categories')
  @RequirePermissions('products:view')
  @ApiOperation({ summary: 'List product categories with product counts (supports search & status filter)' })
  listCategories(@Query() query: ListCategoriesQueryDto) {
    return this.catalogService.listCategories(query);
  }

  @Post('categories')
  @RequirePermissions('products:create')
  @ApiOperation({ summary: 'Create product category (duplicate code/name protected)' })
  createCategory(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateCategoryDto,
    @Req() req: Request
  ) {
    return this.catalogService.createCategory(actor, dto, req.ip);
  }

  @Patch('categories/:id')
  @RequirePermissions('products:edit')
  @ApiOperation({ summary: 'Update product category names or activate/deactivate it' })
  updateCategory(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryDto,
    @Req() req: Request
  ) {
    return this.catalogService.updateCategory(actor, id, dto, req.ip);
  }

  @Get('brands')
  @RequirePermissions('products:view')
  @ApiOperation({ summary: 'List luxury brands' })
  listBrands() {
    return this.catalogService.listBrands();
  }

  @Post('brands')
  @RequirePermissions('products:create')
  @ApiOperation({ summary: 'Create luxury brand' })
  createBrand(@Body() dto: CreateBrandDto) {
    return this.catalogService.createBrand(dto);
  }
}
