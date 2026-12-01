import { Module } from '@nestjs/common';
import { FinanceModule } from '../finance/finance.module';
import { ReportsController } from './reports.controller';
import { BiSalesProfitService } from './bi-sales-profit.service';
import { BiInventoryPurchasingService } from './bi-inventory-purchasing.service';
import { BiFinancialService } from './bi-financial.service';

@Module({
  imports: [FinanceModule],
  controllers: [ReportsController],
  providers: [BiSalesProfitService, BiInventoryPurchasingService, BiFinancialService],
  exports: [BiSalesProfitService, BiInventoryPurchasingService, BiFinancialService],
})
export class ReportsModule {}

