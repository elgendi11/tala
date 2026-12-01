import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { Decimal, dMoney } from '../../common/decimal.util';

export class BiFilterQueryDto {
  @ApiPropertyOptional({ description: 'Start date (YYYY-MM-DD or ISO timestamp, inclusive UTC)' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ description: 'End date (YYYY-MM-DD or ISO timestamp, inclusive UTC)' })
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({ enum: ['daily', 'weekly', 'monthly'], default: 'daily' })
  @IsOptional()
  @IsIn(['daily', 'weekly', 'monthly'])
  granularity?: 'daily' | 'weekly' | 'monthly' = 'daily';

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  productId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  brandId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  paymentMethodCode?: string;

  @ApiPropertyOptional({ description: 'Salesperson / cashier user ID' })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    enum: ['product', 'category', 'brand', 'salesperson', 'paymentMethod'],
    default: 'product',
  })
  @IsOptional()
  @IsIn(['product', 'category', 'brand', 'salesperson', 'paymentMethod'])
  groupBy?: 'product' | 'category' | 'brand' | 'salesperson' | 'paymentMethod' = 'product';

  @ApiPropertyOptional({
    enum: [
      'ALL',
      'LOW_STOCK',
      'OUT_OF_STOCK',
      'DAMAGED_QUARANTINED',
      'FAST_MOVING',
      'SLOW_MOVING',
      'DEAD_STOCK',
    ],
    default: 'ALL',
  })
  @IsOptional()
  @IsIn([
    'ALL',
    'LOW_STOCK',
    'OUT_OF_STOCK',
    'DAMAGED_QUARANTINED',
    'FAST_MOVING',
    'SLOW_MOVING',
    'DEAD_STOCK',
  ])
  stockStatus?:
    | 'ALL'
    | 'LOW_STOCK'
    | 'OUT_OF_STOCK'
    | 'DAMAGED_QUARANTINED'
    | 'FAST_MOVING'
    | 'SLOW_MOVING'
    | 'DEAD_STOCK' = 'ALL';

  @ApiPropertyOptional({ default: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  slowDays?: number = 30;

  @ApiPropertyOptional({ default: 60 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(730)
  deadDays?: number = 60;

  @ApiPropertyOptional({
    enum: ['suppliers', 'products', 'payments', 'returns', 'receiving-variance', 'cost-trends'],
    default: 'suppliers',
  })
  @IsOptional()
  @IsIn(['suppliers', 'products', 'payments', 'returns', 'receiving-variance', 'cost-trends'])
  purchasingView?:
    | 'suppliers'
    | 'products'
    | 'payments'
    | 'returns'
    | 'receiving-variance'
    | 'cost-trends' = 'suppliers';

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sortBy?: string;

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortDir?: 'asc' | 'desc' = 'desc';
}

export class ExportBiQueryDto extends BiFilterQueryDto {
  @ApiPropertyOptional({
    enum: [
      'sales-series',
      'sales-breakdown',
      'inventory',
      'inventory-movements',
      'profitability',
      'purchasing',
      'customers',
      'financial-expenses',
      'financial-revenues',
      'cash-movements',
      'refunds',
    ],
    default: 'sales-breakdown',
  })
  @IsOptional()
  @IsIn([
    'sales-series',
    'sales-breakdown',
    'inventory',
    'inventory-movements',
    'profitability',
    'purchasing',
    'customers',
    'financial-expenses',
    'financial-revenues',
    'cash-movements',
    'refunds',
  ])
  section?:
    | 'sales-series'
    | 'sales-breakdown'
    | 'inventory'
    | 'inventory-movements'
    | 'profitability'
    | 'purchasing'
    | 'customers'
    | 'financial-expenses'
    | 'financial-revenues'
    | 'cash-movements'
    | 'refunds' = 'sales-breakdown';
}

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Normalizes date boundaries consistently:
 * - Date-only YYYY-MM-DD maps `from` to 00:00:00.000Z and `to` to 23:59:59.999Z.
 * - Full ISO timestamps preserve exact boundaries.
 */
export function normalizeDateBounds(from?: string, to?: string): {
  fromDate: Date | null;
  toDate: Date | null;
} {
  const fromDate = from
    ? new Date(DATE_ONLY_RE.test(from.trim()) ? `${from.trim()}T00:00:00.000Z` : from.trim())
    : null;
  const toDate = to
    ? new Date(DATE_ONLY_RE.test(to.trim()) ? `${to.trim()}T23:59:59.999Z` : to.trim())
    : null;
  return { fromDate, toDate };
}

/**
 * Decimal-safe profitability calculation using historical COGS snapshot.
 * Explicitly computes Operating Result (never mislabeled Net Profit).
 */
export function computeProfitabilityStatement(input: {
  grossSales: number | string;
  discounts: number | string;
  salesReturnsExVat: number | string;
  grossCogs: number | string;
  returnedResellableCogs: number | string;
  otherOperatingRevenue: number | string;
  operatingExpenses: number | string;
}) {
  const grossSales = dMoney(input.grossSales);
  const discounts = dMoney(input.discounts);
  const salesReturns = dMoney(input.salesReturnsExVat);
  const netSales = dMoney(grossSales.minus(discounts).minus(salesReturns));
  const cogs = dMoney(new Decimal(input.grossCogs).minus(input.returnedResellableCogs));
  const grossProfit = dMoney(netSales.minus(cogs));
  const grossMarginPct = netSales.gt(0)
    ? grossProfit.div(netSales).mul(100).toDecimalPlaces(2).toNumber()
    : 0;
  const otherOperatingRevenue = dMoney(input.otherOperatingRevenue);
  const operatingExpenses = dMoney(input.operatingExpenses);
  const operatingResult = dMoney(
    grossProfit.plus(otherOperatingRevenue).minus(operatingExpenses)
  );

  return {
    grossSales: grossSales.toNumber(),
    discounts: discounts.toNumber(),
    salesReturns: salesReturns.toNumber(),
    netSales: netSales.toNumber(),
    cogs: cogs.toNumber(),
    grossProfit: grossProfit.toNumber(),
    grossMarginPct,
    otherOperatingRevenue: otherOperatingRevenue.toNumber(),
    operatingExpenses: operatingExpenses.toNumber(),
    operatingResult: operatingResult.toNumber(),
    operatingResultLabel: 'Operating Result (excludes income taxes and depreciation)',
  };
}

/**
 * Encodes tabular rows as Excel-compatible UTF-8 BOM CSV with RFC-4180 quoting
 * and spreadsheet formula injection mitigation.
 */
export function formatCsvWithBom(
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][]
): string {
  const escapeCell = (val: string | number | boolean | null | undefined): string => {
    if (val === null || val === undefined) return '""';
    let str = String(val);
    if (/^[=+\t@]/.test(str)) {
      str = `'${str}`;
    }
    return `"${str.replace(/"/g, '""')}"`;
  };

  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => r.map(escapeCell).join(',')),
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}

