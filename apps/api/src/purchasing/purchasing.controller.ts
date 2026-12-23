import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { PurchasesService } from './purchases.service';
import { GoodsReceiptsService } from './goods-receipts.service';
import { PurchaseFinanceService } from './purchase-finance.service';
import {
  CancelPurchaseOrderDto,
  CreateGoodsReceiptDto,
  CreatePurchaseInvoiceDto,
  CreatePurchaseOrderDto,
  CreatePurchaseReturnDto,
  CreateSupplierPaymentDto,
  ListPurchasesQueryDto,
  UpdatePurchaseOrderDto,
  UpdateSupplierPaymentDto,
} from './dto/purchasing.dto';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';

@ApiTags('Purchasing')
@ApiBearerAuth()
@Controller('v1')
export class PurchasingController {
  constructor(
    private readonly purchasesService: PurchasesService,
    private readonly goodsReceiptsService: GoodsReceiptsService,
    private readonly financeService: PurchaseFinanceService
  ) {}

  // Purchase Orders
  @Get('purchases')
  @RequirePermissions('purchases.view')
  @ApiOperation({ summary: 'List purchase orders with pagination and filters' })
  listPOs(@CurrentUser() actor: AuthenticatedUser, @Query() query: ListPurchasesQueryDto) {
    return this.purchasesService.findAll(actor, query);
  }

  @Get('purchases/:id')
  @RequirePermissions('purchases.view')
  @ApiOperation({ summary: 'Get purchase order details' })
  getPO(@CurrentUser() actor: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.purchasesService.findOne(actor, id);
  }

  @Post('purchases')
  @RequirePermissions('purchases.create')
  @ApiOperation({ summary: 'Create draft purchase order' })
  createPO(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreatePurchaseOrderDto,
    @Req() req: Request
  ) {
    return this.purchasesService.create(actor, dto, req.ip);
  }

  @Patch('purchases/:id')
  @RequirePermissions('purchases.create')
  @ApiOperation({ summary: 'Edit purchase order (DRAFT only)' })
  updateDraftPO(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePurchaseOrderDto,
    @Req() req: Request
  ) {
    return this.purchasesService.updateDraft(actor, id, dto, req.ip);
  }

  @Post('purchases/:id/submit')
  @RequirePermissions('purchases.create')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Submit draft purchase order for approval' })
  submitPO(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.purchasesService.submitForApproval(actor, id, req.ip);
  }

  @Post('purchases/:id/approve')
  @RequirePermissions('purchases.approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve purchase order' })
  approvePO(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.purchasesService.approve(actor, id, req.ip);
  }

  @Post('purchases/:id/cancel')
  @RequirePermissions('purchases.cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel purchase order before goods receipt' })
  cancelPO(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelPurchaseOrderDto,
    @Req() req: Request
  ) {
    return this.purchasesService.cancel(actor, id, dto.reason, req.ip);
  }

  @Delete('purchases/:id')
  @ApiOperation({
    summary:
      'Delete purchase order (owners/super admins can delete any purchase order and reconcile linked records)',
  })
  removePO(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.purchasesService.remove(actor, id, req.ip);
  }

  // Goods Receipts
  @Get('goods-receipts')
  @RequirePermissions('purchases.view')
  @ApiOperation({ summary: 'List goods receipts' })
  listReceipts(@CurrentUser() actor: AuthenticatedUser) {
    return this.goodsReceiptsService.findAll(actor);
  }

  @Post('goods-receipts')
  @RequirePermissions('purchases.receive')
  @ApiOperation({ summary: 'Receive full or partial goods against approved purchase order' })
  createReceipt(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateGoodsReceiptDto,
    @Req() req: Request
  ) {
    return this.goodsReceiptsService.receive(actor, dto, req.ip);
  }

  // Purchase Invoices
  @Get('purchase-invoices')
  @RequirePermissions('purchases.view')
  @ApiOperation({ summary: 'List supplier purchase invoices' })
  listInvoices(@CurrentUser() actor: AuthenticatedUser) {
    return this.financeService.listInvoices(actor);
  }

  @Post('purchase-invoices')
  @RequirePermissions('purchases.create')
  @ApiOperation({ summary: 'Register supplier purchase invoice' })
  createInvoice(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreatePurchaseInvoiceDto,
    @Req() req: Request
  ) {
    return this.financeService.createInvoice(actor, dto, req.ip);
  }

  @Delete('purchase-invoices/:id')
  @ApiOperation({
    summary: 'Delete supplier purchase invoice and reconcile supplier balance (owner/super admin only)',
  })
  removeInvoice(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.financeService.removeInvoice(actor, id, req.ip);
  }

  // Supplier Payments
  @Get('supplier-payments')
  @RequirePermissions('purchases.view')
  @ApiOperation({ summary: 'List supplier payments' })
  listPayments(@CurrentUser() actor: AuthenticatedUser) {
    return this.financeService.listPayments(actor);
  }

  @Post('supplier-payments')
  @RequirePermissions('supplier_payments.create')
  @ApiOperation({ summary: 'Record idempotent full or partial supplier payment' })
  createPayment(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateSupplierPaymentDto,
    @Req() req: Request
  ) {
    return this.financeService.createPayment(actor, dto, req.ip);
  }

  @Patch('supplier-payments/:id')
  @RequirePermissions('supplier_payments.create')
  @ApiOperation({ summary: 'Edit an existing supplier payment and reconcile balances and cash/bank movements' })
  updatePayment(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSupplierPaymentDto,
    @Req() req: Request
  ) {
    return this.financeService.updatePayment(actor, id, dto, req.ip);
  }

  // Purchase Returns
  @Get('purchase-returns')
  @RequirePermissions('purchases.view')
  @ApiOperation({ summary: 'List purchase returns to suppliers' })
  listReturns(@CurrentUser() actor: AuthenticatedUser) {
    return this.financeService.listReturns(actor);
  }

  @Post('purchase-returns')
  @RequirePermissions('purchases.return')
  @ApiOperation({ summary: 'Create supplier purchase return and deduct stock/balance' })
  createReturn(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreatePurchaseReturnDto,
    @Req() req: Request
  ) {
    return this.financeService.createReturn(actor, dto, req.ip);
  }
}

