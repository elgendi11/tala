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
import { SuppliersService } from './suppliers.service';
import {
  CreateSupplierDto,
  ListSuppliersQueryDto,
  UpdateSupplierDto,
} from './dto/suppliers.dto';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';

@ApiTags('Suppliers')
@ApiBearerAuth()
@Controller('v1/suppliers')
export class SuppliersController {
  constructor(private readonly suppliersService: SuppliersService) {}

  @Get()
  @RequirePermissions('suppliers.view')
  @ApiOperation({ summary: 'List suppliers with pagination and search' })
  findAll(@Query() query: ListSuppliersQueryDto) {
    return this.suppliersService.findAll(query);
  }

  @Get(':id')
  @RequirePermissions('suppliers.view')
  @ApiOperation({ summary: 'Get supplier details and balance summary' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.suppliersService.findOne(id);
  }

  @Post()
  @RequirePermissions('suppliers.create')
  @ApiOperation({ summary: 'Create supplier record' })
  create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateSupplierDto,
    @Req() req: Request
  ) {
    return this.suppliersService.create(actor, dto, req.ip);
  }

  @Patch(':id')
  @RequirePermissions('suppliers.edit')
  @ApiOperation({ summary: 'Update supplier details' })
  update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSupplierDto,
    @Req() req: Request
  ) {
    return this.suppliersService.update(actor, id, dto, req.ip);
  }

  @Patch(':id/archive')
  @RequirePermissions('suppliers.edit')
  @ApiOperation({ summary: 'Archive supplier without losing procurement history' })
  archive(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.suppliersService.archive(actor, id, req.ip);
  }

  @Delete(':id')
  @ApiOperation({
    summary:
      'Delete supplier (owners/super admins can force-delete any supplier including linked procurement records)',
  })
  remove(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.suppliersService.remove(actor, id, req.ip);
  }

  @Get(':id/purchases')
  @RequirePermissions('suppliers.view')
  @ApiOperation({ summary: 'Get purchase order history for supplier' })
  getPurchases(@Param('id', ParseUUIDPipe) id: string) {
    return this.suppliersService.getPurchases(id);
  }

  @Get(':id/statement')
  @RequirePermissions('supplier_statements.view')
  @ApiOperation({ summary: 'Generate reconciled chronological supplier account statement' })
  getStatement(@Param('id', ParseUUIDPipe) id: string) {
    return this.suppliersService.getStatement(id);
  }
}

