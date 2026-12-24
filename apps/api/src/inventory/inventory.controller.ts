import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { InventoryService } from './inventory.service';
import {
  AdjustStockDto,
  ClearStockDto,
  CreateStockCountDto,
  IssueStockDto,
  ListInventoryQueryDto,
  ListMovementsQueryDto,
  OpeningStockDto,
  ReceiveStockDto,
} from './dto/inventory.dto';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';

@ApiTags('Inventory')
@ApiBearerAuth()
@Controller('v1/inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  @RequirePermissions('inventory:view')
  @ApiOperation({ summary: 'List store inventory balances and valuation' })
  getBalances(@CurrentUser() actor: AuthenticatedUser, @Query() query: ListInventoryQueryDto) {
    return this.inventoryService.getBalances(actor, query);
  }

  @Get('alerts')
  @RequirePermissions('inventory:view')
  @ApiOperation({ summary: 'List low-stock alerts and reorder recommendations' })
  getAlerts(@CurrentUser() actor: AuthenticatedUser) {
    return this.inventoryService.getLowStockAlerts(actor);
  }

  @Get('movements')
  @RequirePermissions('inventory:view')
  @ApiOperation({ summary: 'List immutable inventory movement ledger' })
  getMovements(@CurrentUser() actor: AuthenticatedUser, @Query() query: ListMovementsQueryDto) {
    return this.inventoryService.getMovements(actor, query);
  }

  @Post('opening-stock')
  @RequirePermissions('inventory:create')
  @ApiOperation({ summary: 'Record opening stock and initial weighted average cost' })
  openingStock(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: OpeningStockDto,
    @Req() req: Request
  ) {
    return this.inventoryService.recordOpeningStock(actor, dto, req.ip);
  }

  @Post('receive')
  @RequirePermissions('inventory:create')
  @ApiOperation({ summary: 'Receive inventory and recalculate Moving Weighted Average Cost' })
  receive(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: ReceiveStockDto,
    @Req() req: Request
  ) {
    return this.inventoryService.receiveStock(actor, dto, req.ip);
  }

  @Post('issue')
  @RequirePermissions('inventory:edit')
  @ApiOperation({ summary: 'Issue stock (sale, supplier return, damage, write-off)' })
  issue(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: IssueStockDto,
    @Req() req: Request
  ) {
    return this.inventoryService.issueStock(actor, dto, req.ip);
  }

  @Post('adjust')
  @RequirePermissions('inventory:edit')
  @ApiOperation({ summary: 'Authorized stock adjustment with immutable movement record' })
  adjust(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: AdjustStockDto,
    @Req() req: Request
  ) {
    return this.inventoryService.adjustStock(actor, dto, req.ip);
  }

  @Post('clear-stock')
  @RequirePermissions('inventory:edit')
  @ApiOperation({
    summary:
      'Zero out accidental stock balance with immutable movement record without affecting cash, sales, or suppliers',
  })
  clearStock(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: ClearStockDto,
    @Req() req: Request
  ) {
    return this.inventoryService.clearStock(actor, dto, req.ip);
  }

  @Post('stock-counts')
  @RequirePermissions('inventory:manage')
  @ApiOperation({ summary: 'Submit physical stock count and reconcile variances' })
  stockCount(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateStockCountDto,
    @Req() req: Request
  ) {
    return this.inventoryService.recordStockCount(actor, dto, req.ip);
  }
}

