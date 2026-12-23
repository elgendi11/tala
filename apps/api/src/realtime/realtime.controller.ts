import { Controller, Get, Header, MessageEvent, Query, Sse } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Observable } from 'rxjs';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RealtimeEventsService } from './realtime-events.service';

@ApiTags('Realtime Events')
@ApiBearerAuth()
@Roles(
  'OWNER',
  'SUPER_ADMIN',
  'STORE_MANAGER',
  'ACCOUNTANT',
  'CASHIER',
  'INVENTORY_MANAGER',
  'SALES_EMPLOYEE'
)
@Controller('v1/events')
export class RealtimeController {
  constructor(private readonly realtimeEvents: RealtimeEventsService) {}

  @Sse('stream')
  @SkipThrottle()
  @Header('Cache-Control', 'no-cache, no-transform')
  @Header('X-Accel-Buffering', 'no')
  @ApiOperation({ summary: 'Real-time store event stream (SSE) for instant mobile/web updates' })
  stream(@CurrentUser() actor: AuthenticatedUser): Observable<MessageEvent> {
    return this.realtimeEvents.getStoreSseStream(actor.storeId, actor.id, actor.roles);
  }

  @Get('recent')
  @ApiOperation({ summary: 'Get recent real-time operational notifications for active store' })
  getRecent(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('limit') limit?: string
  ) {
    const parsedLimit = limit ? Number(limit) : 30;
    return {
      items: this.realtimeEvents.getRecent(
        actor.storeId,
        Number.isFinite(parsedLimit) ? parsedLimit : 30,
        actor.id,
        actor.roles
      ),
    };
  }
}
