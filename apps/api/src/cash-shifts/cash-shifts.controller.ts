import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { CashShiftsService } from './cash-shifts.service';
import {
  CloseCashShiftDto,
  CreateCashMovementDto,
  ListShiftsQueryDto,
  OpenCashShiftDto,
} from './dto/cash-shifts.dto';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';

@ApiTags('Cash Register & Shifts')
@ApiBearerAuth()
@Controller('v1')
export class CashShiftsController {
  constructor(private readonly cashShiftsService: CashShiftsService) {}

  @Get('cash-registers')
  @RequirePermissions('cash_shifts:view')
  @ApiOperation({ summary: 'List active store cash registers' })
  listRegisters(@CurrentUser() actor: AuthenticatedUser) {
    return this.cashShiftsService.listRegisters(actor);
  }

  @Get('cash-shifts/current')
  @RequirePermissions('cash_shifts:view')
  @ApiOperation({ summary: 'Get active open cash shift and live cash reconciliation summary' })
  getCurrent(@CurrentUser() actor: AuthenticatedUser) {
    return this.cashShiftsService.getCurrentShift(actor);
  }

  @Get('cash-shifts/suggested-opening')
  @RequirePermissions('cash_shifts:view')
  @ApiOperation({ summary: 'Get suggested opening cash float based on authoritative store physical cash balance' })
  getSuggestedOpening(@CurrentUser() actor: AuthenticatedUser) {
    return this.cashShiftsService.getSuggestedOpeningCash(actor);
  }

  @Get('cash-shifts')
  @RequirePermissions('cash_shifts:view')
  @ApiOperation({ summary: 'List shift history' })
  listShifts(@CurrentUser() actor: AuthenticatedUser, @Query() query: ListShiftsQueryDto) {
    return this.cashShiftsService.listShifts(actor, query);
  }

  @Post('cash-shifts/open')
  @RequirePermissions('cash_shifts:create')
  @ApiOperation({ summary: 'Open a new cashier shift with opening cash float' })
  openShift(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: OpenCashShiftDto,
    @Req() req: Request
  ) {
    return this.cashShiftsService.openShift(actor, dto, req.ip);
  }

  @Post('cash-shifts/:id/movements')
  @RequirePermissions('cash_shifts:edit')
  @ApiOperation({ summary: 'Record authorized cash in/out movement on open shift' })
  recordMovement(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateCashMovementDto,
    @Req() req: Request
  ) {
    return this.cashShiftsService.recordMovement(actor, id, dto, req.ip);
  }

  @Post('cash-shifts/:id/close')
  @RequirePermissions('cash_shifts:edit')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Close shift and reconcile expected vs counted physical cash' })
  closeShift(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CloseCashShiftDto,
    @Req() req: Request
  ) {
    return this.cashShiftsService.closeShift(actor, id, dto, req.ip);
  }
}

