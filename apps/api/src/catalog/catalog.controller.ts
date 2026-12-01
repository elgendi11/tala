import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CatalogService } from './catalog.service';
import { CreateBrandDto, CreateCategoryDto, UpdateCategoryDto } from './dto/catalog.dto';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';

@ApiTags('Catalog')
@ApiBearerAuth()
@Controller('v1')
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get('categories')
  @RequirePermissions('products:view')
  @ApiOperation({ summary: 'List accessory categories (AR & EN)' })
  listCategories() {
    return this.catalogService.listCategories();
  }

  @Post('categories')
  @RequirePermissions('products:create')
  @ApiOperation({ summary: 'Create accessory category' })
  createCategory(@Body() dto: CreateCategoryDto) {
    return this.catalogService.createCategory(dto);
  }

  @Patch('categories/:id')
  @RequirePermissions('products:edit')
  @ApiOperation({ summary: 'Update accessory category' })
  updateCategory(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCategoryDto) {
    return this.catalogService.updateCategory(id, dto);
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

