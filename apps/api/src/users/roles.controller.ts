import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { RolesService } from './roles.service';
import { CreateRoleDto, UpdateRoleDto } from './dto/users.dto';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';

@ApiTags('Roles')
@ApiBearerAuth()
@Controller('v1/roles')
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  @RequirePermissions('users:view')
  @ApiOperation({ summary: 'List all roles with permissions and user counts' })
  findAll() {
    return this.rolesService.findAll();
  }

  @Get('permissions')
  @RequirePermissions('users:view')
  @ApiOperation({ summary: 'List all available system permissions' })
  listPermissions() {
    return this.rolesService.listPermissions();
  }

  @Post()
  @RequirePermissions('users:manage')
  @ApiOperation({ summary: 'Create a custom role with permissions' })
  create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateRoleDto,
    @Req() req: Request
  ) {
    return this.rolesService.create(actor, dto, req.ip);
  }

  @Patch(':id')
  @RequirePermissions('users:manage')
  @ApiOperation({ summary: 'Update role details and permissions' })
  update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoleDto,
    @Req() req: Request
  ) {
    return this.rolesService.update(actor, id, dto, req.ip);
  }

  @Delete(':id')
  @RequirePermissions('users:manage')
  @ApiOperation({ summary: 'Delete a custom role' })
  remove(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.rolesService.remove(actor, id, req.ip);
  }
}
