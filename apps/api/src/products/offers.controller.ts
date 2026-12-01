import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CreateProductOfferDto } from './dto/offers.dto';
import { OffersService } from './offers.service';

@ApiTags('Offers & Promotions')
@ApiBearerAuth()
@Controller('v1/offers')
export class OffersController {
  constructor(private readonly offersService: OffersService) {}

  @Get()
  @ApiOperation({ summary: 'List active promotional offers for the store' })
  list(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('includeExpired') includeExpired?: string
  ) {
    return this.offersService.listOffers(actor, includeExpired === 'true');
  }

  @Post()
  @Roles('OWNER', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'Create/apply a time-bound promotional offer on a product (Owner only)' })
  create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateProductOfferDto,
    @Req() req: Request
  ) {
    return this.offersService.createOffer(actor, dto, req.ip);
  }

  @Patch(':id/end')
  @Roles('OWNER', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'End an active promotional offer immediately (Owner only)' })
  end(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.offersService.endOffer(actor, id, req.ip);
  }
}
