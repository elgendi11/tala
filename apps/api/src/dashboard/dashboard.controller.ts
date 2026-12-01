import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { DashboardService } from './dashboard.service';
import { DashboardQueryDto } from './dto/dashboard.dto';

@ApiTags('Executive Dashboard & Control Center')
@ApiBearerAuth()
@Controller('v1/dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('control-center')
  @RequirePermissions('dashboard:view')
  @ApiOperation({
    summary:
      'Executive control-center aggregating Phase H BI metrics, period comparisons, separated cash/bank position, and live Action Center alerts',
  })
  getControlCenter(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: DashboardQueryDto
  ) {
    return this.dashboardService.getControlCenter(actor, query);
  }
}

