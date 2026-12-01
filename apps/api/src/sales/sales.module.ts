import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { SalesController } from './sales.controller';
import { PosService } from './pos.service';
import { SalesReturnsService } from './sales-returns.service';

@Module({
  imports: [InventoryModule],
  controllers: [SalesController],
  providers: [PosService, SalesReturnsService],
  exports: [PosService, SalesReturnsService],
})
export class SalesModule {}

