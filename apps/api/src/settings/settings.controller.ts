import { Body, Controller, Get, Patch, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { UpdateStoreSettingsDto } from './dto/settings.dto';
import { SettingsService } from './settings.service';

@ApiTags('Settings')
@ApiBearerAuth()
@Controller('v1/settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get('fiscal')
  @ApiOperation({ summary: 'Get authenticated store fiscal/display settings for POS and receipts' })
  getFiscalDisplay(@CurrentUser() actor: AuthenticatedUser) {
    return this.settingsService.getSettings(actor);
  }

  @Get()
  @RequirePermissions('settings:view')
  @ApiOperation({ summary: 'Get full store settings' })
  getSettings(@CurrentUser() actor: AuthenticatedUser) {
    return this.settingsService.getSettings(actor);
  }

  @Patch()
  @RequirePermissions('settings:edit')
  @ApiOperation({ summary: 'Update store settings (tax rate optional, tax number, language, negative stock)' })
  updateSettings(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: UpdateStoreSettingsDto,
    @Req() req: Request
  ) {
    return this.settingsService.updateSettings(actor, dto, req.ip);
  }
}

