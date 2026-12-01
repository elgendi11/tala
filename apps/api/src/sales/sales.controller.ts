import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { PosService } from './pos.service';
import { SalesReturnsService } from './sales-returns.service';
import {
  CreateSalesReturnDto,
  ListInvoicesQueryDto,
  PosCheckoutDto,
  PosSearchQueryDto,
  SalesReportQueryDto,
} from './dto/sales.dto';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';

@ApiTags('POS & Sales')
@ApiBearerAuth()
@Controller('v1')
export class SalesController {
  constructor(
    private readonly posService: PosService,
    private readonly salesReturnsService: SalesReturnsService
  ) {}

  @Get('pos/products')
  @RequirePermissions('pos:view')
  @ApiOperation({ summary: 'Fast POS product search by barcode, SKU, or Arabic/English name' })
  searchPosProducts(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: PosSearchQueryDto
  ) {
    return this.posService.searchProducts(actor, query);
  }

  @Get('pos/payment-methods')
  @RequirePermissions('pos:view')
  @ApiOperation({ summary: 'List active payment methods' })
  listPaymentMethods() {
    return this.posService.listPaymentMethods();
  }

  @Post('pos/checkout')
  @RequirePermissions('pos:create')
  @ApiOperation({ summary: 'Execute atomic POS checkout transaction with idempotency key' })
  checkout(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: PosCheckoutDto,
    @Req() req: Request
  ) {
    return this.posService.checkout(actor, dto, req.ip);
  }

  @Get('invoices')
  @RequirePermissions('invoices:view')
  @ApiOperation({ summary: 'List sales invoices with search and pagination' })
  listInvoices(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: ListInvoicesQueryDto
  ) {
    return this.salesReturnsService.listInvoices(actor, query);
  }

  @Get('invoices/:id')
  @RequirePermissions('invoices:view')
  @ApiOperation({ summary: 'Get immutable sales invoice details' })
  getInvoice(@CurrentUser() actor: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.salesReturnsService.getInvoice(actor, id);
  }

  @Get('sales-returns')
  @RequirePermissions('sales_returns:view')
  @ApiOperation({ summary: 'List sales returns' })
  listReturns(@CurrentUser() actor: AuthenticatedUser) {
    return this.salesReturnsService.listReturns(actor);
  }

  @Post('sales-returns')
  @RequirePermissions('sales_returns:create')
  @ApiOperation({ summary: 'Process partial or full sales return with disposition & refund' })
  createReturn(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateSalesReturnDto,
    @Req() req: Request
  ) {
    return this.salesReturnsService.processReturn(actor, dto, req.ip);
  }

  @Get('reports/sales')
  @RequirePermissions('reports:view')
  @ApiOperation({ summary: 'Get sales, COGS, gross profit, and payment breakdown report' })
  getSalesReport(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: SalesReportQueryDto
  ) {
    return this.salesReturnsService.getSalesReport(actor, query);
  }
}

