import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { UsersService } from './users.service';
import {
  CreateUserDto,
  ListUsersQueryDto,
  UpdateUserDto,
  UpdateUserRolesDto,
  UpdateUserStatusDto,
  UserShiftActivityQueryDto,
} from './dto/users.dto';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('v1/users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @RequirePermissions('users:view')
  @ApiOperation({ summary: 'List store users with pagination and search' })
  findAll(@CurrentUser() actor: AuthenticatedUser, @Query() query: ListUsersQueryDto) {
    return this.usersService.findAll(actor, query);
  }

  @Get(':id')
  @RequirePermissions('users:view')
  @ApiOperation({ summary: 'Get single user by UUID' })
  findOne(@CurrentUser() actor: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.findOne(actor, id);
  }

  @Post()
  @RequirePermissions('users:create')
  @ApiOperation({ summary: 'Create user with Argon2id password and role assignments' })
  create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateUserDto,
    @Req() req: Request
  ) {
    return this.usersService.create(actor, dto, req.ip);
  }

  @Patch(':id')
  @RequirePermissions('users:edit')
  @ApiOperation({ summary: 'Update user profile details' })
  update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
    @Req() req: Request
  ) {
    return this.usersService.update(actor, id, dto, req.ip);
  }

  @Patch(':id/status')
  @RequirePermissions('users:manage')
  @ApiOperation({ summary: 'Activate or deactivate user account' })
  updateStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserStatusDto,
    @Req() req: Request
  ) {
    return this.usersService.updateStatus(actor, id, dto.isActive, req.ip);
  }

  @Patch(':id/roles')
  @RequirePermissions('users:manage')
  @ApiOperation({ summary: 'Assign roles to user (privilege escalation protected)' })
  updateRoles(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserRolesDto,
    @Req() req: Request
  ) {
    return this.usersService.updateRoles(actor, id, dto.roleCodes, req.ip);
  }

  @Post(':id/revoke-sessions')
  @RequirePermissions('users:manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke all active refresh sessions for user' })
  revokeSessions(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.usersService.revokeSessions(actor, id, req.ip);
  }

  @Delete(':id')
  @RequirePermissions('users:manage')
  @ApiOperation({ summary: 'Delete user without historical sales or shift records' })
  remove(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.usersService.remove(actor, id, req.ip);
  }

  @Get(':id/shift-activity')
  @RequirePermissions('users:view')
  @ApiOperation({ summary: 'List operations performed by user during their shift' })
  getShiftActivity(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: UserShiftActivityQueryDto
  ) {
    return this.usersService.getShiftActivity(actor, id, query);
  }
}

