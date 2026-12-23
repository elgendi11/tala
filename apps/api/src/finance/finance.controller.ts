import {
  Body,
  Controller,
  Get,
  Header,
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
import { ExpensesService } from './expenses.service';
import { RevenuesService } from './revenues.service';
import { FinancialReportsService } from './financial-reports.service';
import {
  CreateExpenseCategoryDto,
  CreateExpenseDto,
  CreateManualRevenueDto,
  CreateRecurringExpenseDto,
  CreateRevenueCategoryDto,
  FinancialReportQueryDto,
  ListExpensesQueryDto,
  ListRevenuesQueryDto,
  PayExpenseDto,
  RejectExpenseDto,
  ReverseExpenseDto,
  UpdateExpenseCategoryDto,
  UpdateExpenseDto,
  UpdateRevenueCategoryDto,
} from './dto/finance.dto';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';

@ApiTags('Finance, Expenses & Revenues')
@ApiBearerAuth()
@Controller('v1')
export class FinanceController {
  constructor(
    private readonly expensesService: ExpensesService,
    private readonly revenuesService: RevenuesService,
    private readonly reportsService: FinancialReportsService
  ) {}

  // ============================================================================
  // EXPENSE CATEGORIES & EXPENSES
  // ============================================================================

  @Get('expense-categories')
  @RequirePermissions('expenses.view')
  @ApiOperation({ summary: 'List expense categories and subcategories' })
  listExpenseCategories() {
    return this.expensesService.listCategories();
  }

  @Post('expense-categories')
  @RequirePermissions('expenses.create')
  @ApiOperation({ summary: 'Create expense category or subcategory' })
  createExpenseCategory(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateExpenseCategoryDto,
    @Req() req: Request
  ) {
    return this.expensesService.createCategory(dto, actor, req.ip);
  }

  @Patch('expense-categories/:id')
  @RequirePermissions('expenses.edit')
  @ApiOperation({ summary: 'Update expense category name' })
  updateExpenseCategory(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateExpenseCategoryDto,
    @Req() req: Request
  ) {
    return this.expensesService.updateCategory(id, dto, actor, req.ip);
  }

  @Get('expenses')
  @RequirePermissions('expenses.view')
  @ApiOperation({ summary: 'List expenses with pagination, filters, and search' })
  listExpenses(@CurrentUser() actor: AuthenticatedUser, @Query() query: ListExpensesQueryDto) {
    return this.expensesService.listExpenses(actor, query);
  }

  @Post('expenses')
  @RequirePermissions('expenses.create')
  @ApiOperation({ summary: 'Create draft expense' })
  createExpense(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateExpenseDto,
    @Req() req: Request
  ) {
    return this.expensesService.createExpense(actor, dto, req.ip);
  }

  @Patch('expenses/:id')
  @RequirePermissions('expenses.edit')
  @ApiOperation({ summary: 'Edit draft or rejected expense' })
  updateExpense(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateExpenseDto,
    @Req() req: Request
  ) {
    return this.expensesService.updateExpense(actor, id, dto, req.ip);
  }

  @Post('expenses/:id/submit')
  @RequirePermissions('expenses.submit')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Submit expense for approval' })
  submitExpense(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.expensesService.submitExpense(actor, id, req.ip);
  }

  @Post('expenses/:id/approve')
  @RequirePermissions('expenses.approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve expense' })
  approveExpense(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.expensesService.approveExpense(actor, id, req.ip);
  }

  @Post('expenses/:id/reject')
  @RequirePermissions('expenses.approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject pending expense' })
  rejectExpense(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectExpenseDto,
    @Req() req: Request
  ) {
    return this.expensesService.rejectExpense(actor, id, dto.reason, req.ip);
  }

  @Post('expenses/:id/cancel')
  @RequirePermissions('expenses.cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel unpaid expense' })
  cancelExpense(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.expensesService.cancelExpense(actor, id, req.ip);
  }

  @Post('expenses/:id/pay')
  @RequirePermissions('expenses.pay')
  @ApiOperation({ summary: 'Record full or partial idempotent expense payment (CASH or BANK)' })
  payExpense(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PayExpenseDto,
    @Req() req: Request
  ) {
    return this.expensesService.payExpense(actor, id, dto, req.ip);
  }

  @Post('expenses/:id/reverse')
  @RequirePermissions('expenses.approve')
  @ApiOperation({ summary: 'Create controlled reversal for approved or paid expense' })
  reverseExpense(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReverseExpenseDto,
    @Req() req: Request
  ) {
    return this.expensesService.reverseExpense(actor, id, dto.reason, req.ip);
  }

  // Recurring Expenses
  @Get('recurring-expenses')
  @RequirePermissions('expenses.view')
  @ApiOperation({ summary: 'List recurring expense schedules' })
  listRecurring(@CurrentUser() actor: AuthenticatedUser) {
    return this.expensesService.listRecurring(actor);
  }

  @Post('recurring-expenses')
  @RequirePermissions('expenses.create')
  @ApiOperation({ summary: 'Create recurring expense schedule' })
  createRecurring(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateRecurringExpenseDto
  ) {
    return this.expensesService.createRecurring(actor, dto);
  }

  @Post('recurring-expenses/generate')
  @RequirePermissions('expenses.create')
  @ApiOperation({ summary: 'Generate due recurring expenses' })
  generateRecurring(@CurrentUser() actor: AuthenticatedUser) {
    return this.expensesService.generateDueRecurring(actor);
  }

  // ============================================================================
  // REVENUE MANAGEMENT
  // ============================================================================

  @Get('revenue-categories')
  @RequirePermissions('revenue.view')
  @ApiOperation({ summary: 'List manual revenue categories' })
  listRevenueCategories() {
    return this.revenuesService.listCategories();
  }

  @Post('revenue-categories')
  @RequirePermissions('revenue.create')
  @ApiOperation({ summary: 'Create revenue category' })
  createRevenueCategory(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateRevenueCategoryDto,
    @Req() req: Request
  ) {
    return this.revenuesService.createCategory(dto, actor, req.ip);
  }

  @Patch('revenue-categories/:id')
  @RequirePermissions('revenue.create')
  @ApiOperation({ summary: 'Update revenue category name' })
  updateRevenueCategory(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRevenueCategoryDto,
    @Req() req: Request
  ) {
    return this.revenuesService.updateCategory(id, dto, actor, req.ip);
  }

  @Get('revenues/summary')
  @RequirePermissions('revenue.view')
  @ApiOperation({
    summary: 'Get reconciled revenue KPI summary (POS gross/net sales, returns, tax, and other operating revenue)',
  })
  getRevenuesSummary(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: FinancialReportQueryDto
  ) {
    return this.reportsService.getRevenuesSummary(actor, query);
  }

  @Get('revenues')
  @RequirePermissions('revenue.view')
  @ApiOperation({ summary: 'List recognized revenue entries (POS + manual)' })
  listRevenues(@CurrentUser() actor: AuthenticatedUser, @Query() query: ListRevenuesQueryDto) {
    return this.revenuesService.listRevenues(actor, query);
  }

  @Post('revenues')
  @RequirePermissions('revenue.create')
  @ApiOperation({ summary: 'Record non-POS manual revenue entry' })
  createManualRevenue(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateManualRevenueDto,
    @Req() req: Request
  ) {
    return this.revenuesService.createManualRevenue(actor, dto, req.ip);
  }

  @Post('revenues/:id/approve')
  @RequirePermissions('revenue.approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve pending manual revenue and post cash/bank collection' })
  approveRevenue(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.revenuesService.approveManualRevenue(actor, id, req.ip);
  }

  @Post('revenues/:id/reverse')
  @RequirePermissions('revenue.approve')
  @ApiOperation({ summary: 'Reverse manual revenue entry cleanly' })
  reverseRevenue(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReverseExpenseDto,
    @Req() req: Request
  ) {
    return this.revenuesService.reverseManualRevenue(actor, id, dto.reason, req.ip);
  }

  // ============================================================================
  // FINANCIAL REPORTS & BALANCES
  // ============================================================================

  @Get('financial-reports/summary')
  @RequirePermissions('financial_reports.view')
  @ApiOperation({ summary: 'Get financial dashboard KPIs, Gross Profit, Operating Result, and breakdowns' })
  getFinancialSummary(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: FinancialReportQueryDto
  ) {
    return this.reportsService.getFinancialSummary(actor, query);
  }

  @Get('financial-reports/cash-balances')
  @RequirePermissions('cash_balances.view')
  @ApiOperation({ summary: 'Get separated physical cash and bank balances with recent movements' })
  getCashAndBankBalances(@CurrentUser() actor: AuthenticatedUser) {
    return this.reportsService.getCashAndBankBalances(actor);
  }

  @Get('financial-reports/export')
  @RequirePermissions('financial_reports.export')
  @Header('Content-Type', 'text/csv')
  @ApiOperation({ summary: 'Export financial summary CSV' })
  exportCsv(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: FinancialReportQueryDto
  ) {
    return this.reportsService.exportSummaryCsv(actor, query);
  }
}

