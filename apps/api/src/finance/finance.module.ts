import { Module } from '@nestjs/common';
import { FinanceController } from './finance.controller';
import { ExpensesService } from './expenses.service';
import { RevenuesService } from './revenues.service';
import { FinancialReportsService } from './financial-reports.service';

@Module({
  controllers: [FinanceController],
  providers: [ExpensesService, RevenuesService, FinancialReportsService],
  exports: [ExpensesService, RevenuesService, FinancialReportsService],
})
export class FinanceModule {}

