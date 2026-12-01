import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsIn, IsOptional, IsUUID } from 'class-validator';
import { Decimal, dMoney } from '../../common/decimal.util';
import { normalizeDateBounds } from '../../reports/dto/reports.dto';

export class DashboardQueryDto {
  @ApiPropertyOptional({ description: 'Start date (YYYY-MM-DD or ISO); defaults to today UTC' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ description: 'End date (YYYY-MM-DD or ISO); defaults to today UTC' })
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({
    enum: ['previous_period', 'previous_week', 'none'],
    default: 'previous_period',
  })
  @IsOptional()
  @IsIn(['previous_period', 'previous_week', 'none'])
  compareMode?: 'previous_period' | 'previous_week' | 'none' = 'previous_period';

  @ApiPropertyOptional({ description: 'Optional explicit comparison start date' })
  @IsOptional()
  @IsDateString()
  compareFrom?: string;

  @ApiPropertyOptional({ description: 'Optional explicit comparison end date' })
  @IsOptional()
  @IsDateString()
  compareTo?: string;

  @ApiPropertyOptional({ enum: ['daily', 'weekly', 'monthly'], default: 'daily' })
  @IsOptional()
  @IsIn(['daily', 'weekly', 'monthly'])
  trendGranularity?: 'daily' | 'weekly' | 'monthly' = 'daily';

  @ApiPropertyOptional({ description: 'Active store ID; non-matching store IDs are rejected (403)' })
  @IsOptional()
  @IsUUID()
  storeId?: string;
}

export interface PeriodWindow {
  fromIso: string;
  toIso: string;
  prevFromIso: string | null;
  prevToIso: string | null;
  trendFromIso: string;
  trendToIso: string;
  spanDays: number;
}

export function resolveDashboardWindows(query: DashboardQueryDto, now = new Date()): PeriodWindow {
  const todayStr = now.toISOString().slice(0, 10);
  const { fromDate: rawFrom, toDate: rawTo } = normalizeDateBounds(
    query.from ?? todayStr,
    query.to ?? query.from ?? todayStr
  );

  const fromDate = rawFrom ?? new Date(`${todayStr}T00:00:00.000Z`);
  const toDate = rawTo ?? new Date(`${todayStr}T23:59:59.999Z`);
  const spanMs = Math.max(86_400_000 - 1, toDate.getTime() - fromDate.getTime());
  const spanDays = Math.max(1, Math.round((spanMs + 1) / 86_400_000));

  let prevFromDate: Date | null = null;
  let prevToDate: Date | null = null;

  if (query.compareFrom && query.compareTo) {
    const cmp = normalizeDateBounds(query.compareFrom, query.compareTo);
    prevFromDate = cmp.fromDate;
    prevToDate = cmp.toDate;
  } else if (query.compareMode !== 'none') {
    if (query.compareMode === 'previous_week') {
      prevFromDate = new Date(fromDate.getTime() - 7 * 86_400_000);
      prevToDate = new Date(toDate.getTime() - 7 * 86_400_000);
    } else {
      prevToDate = new Date(fromDate.getTime() - 1);
      prevFromDate = new Date(prevToDate.getTime() - spanMs);
    }
  }

  // If current view is a single day, expand the trend chart window for meaningful series visibility
  let trendFromDate = fromDate;
  if (spanDays <= 1) {
    const gran = query.trendGranularity ?? 'daily';
    const lookbackDays = gran === 'monthly' ? 180 : gran === 'weekly' ? 56 : 14;
    trendFromDate = new Date(toDate.getTime() - lookbackDays * 86_400_000 + 1);
  }

  return {
    fromIso: fromDate.toISOString(),
    toIso: toDate.toISOString(),
    prevFromIso: prevFromDate ? prevFromDate.toISOString() : null,
    prevToIso: prevToDate ? prevToDate.toISOString() : null,
    trendFromIso: trendFromDate.toISOString(),
    trendToIso: toDate.toISOString(),
    spanDays,
  };
}

export interface KpiComparisonMetric {
  value: number;
  previous: number | null;
  delta: number | null;
  deltaPct: number | null;
}

export function buildKpiComparison(current: number, previous: number | null): KpiComparisonMetric {
  const cur = dMoney(current).toNumber();
  if (previous === null) {
    return { value: cur, previous: null, delta: null, deltaPct: null };
  }
  const prev = dMoney(previous).toNumber();
  const delta = dMoney(new Decimal(cur).minus(prev)).toNumber();
  const deltaPct =
    prev === 0
      ? cur === 0
        ? 0
        : null
      : new Decimal(delta).div(Math.abs(prev)).mul(100).toDecimalPlaces(2).toNumber();

  return { value: cur, previous: prev, delta, deltaPct };
}

