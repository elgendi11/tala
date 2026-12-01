import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { BiSalesProfitService } from './bi-sales-profit.service';
import { BiInventoryPurchasingService } from './bi-inventory-purchasing.service';
import { BiFinancialService } from './bi-financial.service';
import { BiFilterQueryDto, ExportBiQueryDto } from './dto/reports.dto';

@ApiTags('Business Intelligence & Advanced Reports')
@ApiBearerAuth()
@Controller('v1/reports')
export class ReportsController {
  constructor(
    private readonly salesProfit: BiSalesProfitService,
    private readonly invPurchasing: BiInventoryPurchasingService,
    private readonly financialBi: BiFinancialService
  ) {}

  @Get('filter-options')
  @RequirePermissions('reports:view')
  @ApiOperation({ summary: 'Get store-scoped BI filter dropdown options' })
  getFilterOptions(@CurrentUser() actor: AuthenticatedUser) {
    return this.financialBi.getFilterOptions(actor);
  }

  @Get('sales-analytics')
  @RequirePermissions('reports:view')
  @ApiOperation({ summary: 'Sales time series, discounts, returns, and multi-dimension breakdown' })
  getSalesAnalytics(@CurrentUser() actor: AuthenticatedUser, @Query() query: BiFilterQueryDto) {
    return this.salesProfit.getSalesAnalytics(actor, query);
  }

  @Get('inventory')
  @RequirePermissions('reports:view')
  @ApiOperation({ summary: 'Stock valuation (MWAC), velocity, low/out/damaged stock, and movement aging' })
  getInventoryReport(@CurrentUser() actor: AuthenticatedUser, @Query() query: BiFilterQueryDto) {
    return this.invPurchasing.getInventoryReport(actor, query);
  }

  @Get('inventory-movements')
  @RequirePermissions('reports:view')
  @ApiOperation({ summary: 'Paginated filtered stock movement ledger report' })
  getInventoryMovements(@CurrentUser() actor: AuthenticatedUser, @Query() query: BiFilterQueryDto) {
    return this.invPurchasing.getInventoryMovementsReport(actor, query);
  }

  @Get('profitability')
  @RequirePermissions('reports:view')
  @ApiOperation({ summary: 'Historical snapshot COGS, gross profit, margin %, and operating result' })
  getProfitability(@CurrentUser() actor: AuthenticatedUser, @Query() query: BiFilterQueryDto) {
    return this.salesProfit.getProfitabilityReport(actor, query);
  }

  @Get('purchasing')
  @RequirePermissions('reports:view')
  @ApiOperation({ summary: 'Purchasing, supplier balances, payments, returns, variance & cost trends' })
  getPurchasing(@CurrentUser() actor: AuthenticatedUser, @Query() query: BiFilterQueryDto) {
    return this.invPurchasing.getPurchasingReport(actor, query);
  }

  @Get('customers')
  @RequirePermissions('reports:view')
  @ApiOperation({ summary: 'Customer spend, returning rate, and store-scoped purchase history' })
  getCustomers(@CurrentUser() actor: AuthenticatedUser, @Query() query: BiFilterQueryDto) {
    return this.invPurchasing.getCustomerReport(actor, query);
  }

  @Get('financial')
  @RequirePermissions('reports:view')
  @ApiOperation({ summary: 'Daily cash, cash vs bank balances, categories, monthly summary & liabilities' })
  getFinancialBi(@CurrentUser() actor: AuthenticatedUser, @Query() query: BiFilterQueryDto) {
    return this.financialBi.getFinancialBiReport(actor, query);
  }

  @Get('export')
  @RequirePermissions('reports:export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="tala-bi-report.csv"')
  @ApiOperation({ summary: 'Export Excel-compatible UTF-8 BOM CSV for any BI report section' })
  exportCsv(@CurrentUser() actor: AuthenticatedUser, @Query() query: ExportBiQueryDto) {
    return this.financialBi.exportBiCsv(actor, query);
  }
}

