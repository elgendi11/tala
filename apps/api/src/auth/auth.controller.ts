import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { ChangePasswordDto, LoginDto, QuickLoginDto, RefreshTokenDto } from './dto/auth.dto';
import { Public } from './decorators/public.decorator';
import { AuthenticatedUser, CurrentUser } from './decorators/current-user.decorator';
import { isAllowedOrigin } from '../common/env-validation';

const REFRESH_COOKIE_NAME = 'tala_refresh_token';

function assertSameOriginCookieSafety(req: Request): void {
  const secFetchSite = req.headers['sec-fetch-site'];
  if (secFetchSite === 'cross-site') {
    throw new ForbiddenException('Cross-site cookie authentication blocked');
  }
  const origin = req.headers.origin;
  if (origin && !isAllowedOrigin(origin)) {
    throw new ForbiddenException('Origin not allowed for cookie session endpoint');
  }
}

function setRefreshCookie(res: Response, token: string): void {
  const sameSite =
    (process.env.COOKIE_SAMESITE as 'strict' | 'lax' | 'none' | undefined) ||
    (process.env.NODE_ENV === 'production' ? 'strict' : 'lax');
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite,
    path: '/api/v1/auth',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

@ApiTags('Auth')
@Controller('v1/auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate user and issue JWT + refresh token' })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ) {
    const bundle = await this.authService.login(
      dto.email,
      dto.password,
      req.headers['user-agent'],
      req.ip
    );
    setRefreshCookie(res, bundle.refreshToken);
    return bundle;
  }

  @Public()
  @Get('quick-roles')
  @ApiOperation({ summary: 'List roles available for quick pilot login when enabled' })
  async quickRoles() {
    return this.authService.getQuickRoles();
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Post('quick-login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Quick role-based pilot login when ALLOW_QUICK_ROLE_LOGIN=true' })
  async quickLogin(
    @Body() dto: QuickLoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ) {
    const bundle = await this.authService.quickLogin(
      dto.roleCode,
      req.headers['user-agent'],
      req.ip
    );
    setRefreshCookie(res, bundle.refreshToken);
    return bundle;
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate refresh token and issue new access token' })
  async refresh(
    @Body() dto: RefreshTokenDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ) {
    assertSameOriginCookieSafety(req);
    const rawToken =
      dto.refreshToken || (req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined) || '';
    const bundle = await this.authService.refresh(
      rawToken,
      req.headers['user-agent'],
      req.ip
    );
    setRefreshCookie(res, bundle.refreshToken);
    return bundle;
  }

  @ApiBearerAuth()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke current refresh session' })
  async logout(
    @Body() dto: RefreshTokenDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ) {
    assertSameOriginCookieSafety(req);
    const rawToken =
      dto.refreshToken || (req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined);
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
    return this.authService.logout(rawToken, user, req.ip);
  }

  @ApiBearerAuth()
  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke all active refresh sessions for current user' })
  async logoutAll(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ) {
    assertSameOriginCookieSafety(req);
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
    return this.authService.logoutAll(user, req.ip);
  }

  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({ summary: 'Get authenticated user profile, roles, and permissions' })
  me(@CurrentUser() user: AuthenticatedUser) {
    return { user };
  }

  @ApiBearerAuth()
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Change password and revoke existing sessions' })
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ) {
    const out = await this.authService.changePassword(
      user,
      dto.currentPassword,
      dto.newPassword,
      req.ip
    );
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
    return out;
  }
}

