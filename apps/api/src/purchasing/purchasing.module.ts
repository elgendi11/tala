import { Module } from '@nestjs/common';
import { PurchasingController } from './purchasing.controller';
import { PurchasesService } from './purchases.service';
import { GoodsReceiptsService } from './goods-receipts.service';
import { PurchaseFinanceService } from './purchase-finance.service';

@Module({
  controllers: [PurchasingController],
  providers: [PurchasesService, GoodsReceiptsService, PurchaseFinanceService],
  exports: [PurchasesService, GoodsReceiptsService, PurchaseFinanceService],
})
export class PurchasingModule {}

