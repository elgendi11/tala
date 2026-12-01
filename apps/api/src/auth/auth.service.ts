import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from './decorators/current-user.decorator';
import { JwtAccessPayload } from './strategies/jwt.strategy';

export interface AuthTokenBundle {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
  user: AuthenticatedUser;
}

const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

@Injectable()
export class AuthService {
  private readonly failedAttempts = new Map<string, { count: number; lockedUntil: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService
  ) {}

  async hashPassword(plain: string): Promise<string> {
    return argon2.hash(plain, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });
  }

  async verifyPassword(hash: string, plain: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, plain);
    } catch {
      return false;
    }
  }

  private hashRefreshToken(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken).digest('hex');
  }

  private generateRawRefreshToken(): string {
    return crypto.randomBytes(48).toString('base64url');
  }

  private async mapUserWithPermissions(userId: string): Promise<AuthenticatedUser | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        roles: {
          include: {
            role: {
              include: {
                permissions: {
                  include: { permission: true },
                },
              },
            },
          },
        },
      },
    });

    if (!user || !user.isActive) return null;

    const roles = user.roles.map((ur) => ur.role.code);
    const permSet = new Set<string>();
    for (const ur of user.roles) {
      for (const rp of ur.role.permissions) {
        permSet.add(rp.permission.code);
      }
    }

    return {
      id: user.id,
      storeId: user.storeId,
      email: user.email,
      fullName: user.fullName,
      fullNameAr: user.fullNameAr,
      roles,
      permissions: Array.from(permSet),
    };
  }

  async loadActiveUserById(userId: string): Promise<AuthenticatedUser | null> {
    return this.mapUserWithPermissions(userId);
  }

  async validateUserCredentials(
    email: string,
    password: string,
    ipAddress?: string
  ): Promise<AuthenticatedUser | null> {
    const normalizedEmail = email.trim().toLowerCase();
    const lockState = this.failedAttempts.get(normalizedEmail);
    if (lockState && lockState.lockedUntil > Date.now()) {
      throw new HttpException(
        'Too many failed login attempts. Account temporarily locked.',
        HttpStatus.TOO_MANY_REQUESTS
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user) {
      return null;
    }

    if (!user.isActive) {
      await this.auditService.log({
        storeId: user.storeId,
        userId: user.id,
        action: 'AUTH_LOGIN_FAILED_DISABLED',
        entityType: 'User',
        entityId: user.id,
        ipAddress,
      });
      return null;
    }

    const valid = await this.verifyPassword(user.passwordHash, password);
    if (!valid) {
      const nextCount = (lockState?.count ?? 0) + 1;
      const lockedUntil = nextCount >= MAX_FAILED_LOGIN_ATTEMPTS ? Date.now() + LOGIN_LOCKOUT_MS : 0;
      this.failedAttempts.set(normalizedEmail, { count: nextCount, lockedUntil });

      await this.auditService.log({
        storeId: user.storeId,
        userId: user.id,
        action: lockedUntil > 0 ? 'AUTH_ACCOUNT_LOCKED' : 'AUTH_LOGIN_FAILED',
        entityType: 'User',
        entityId: user.id,
        afterData: { attempts: nextCount },
        ipAddress,
      });

      if (lockedUntil > 0) {
        throw new HttpException(
          'Too many failed login attempts. Account temporarily locked.',
          HttpStatus.TOO_MANY_REQUESTS
        );
      }
      return null;
    }

    this.failedAttempts.delete(normalizedEmail);
    return this.mapUserWithPermissions(user.id);
  }

  private signAccessToken(user: AuthenticatedUser): { accessToken: string; expiresIn: string } {
    const expiresIn = this.configService.get<string>('JWT_ACCESS_EXPIRES_IN') || '15m';
    const payload: JwtAccessPayload = {
      sub: user.id,
      email: user.email,
      storeId: user.storeId,
      roles: user.roles,
      permissions: user.permissions,
    };
    const accessToken = this.jwtService.sign(payload, {
      expiresIn: expiresIn as JwtSignOptions['expiresIn'],
    });
    return { accessToken, expiresIn };
  }

  private async issueRefreshToken(
    userId: string,
    userAgent?: string,
    ipAddress?: string
  ): Promise<string> {
    const raw = this.generateRawRefreshToken();
    const tokenHash = this.hashRefreshToken(raw);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
        userAgent: userAgent?.slice(0, 250),
        ipAddress: ipAddress?.slice(0, 60),
      },
    });

    return raw;
  }

  async login(
    email: string,
    password: string,
    userAgent?: string,
    ipAddress?: string
  ): Promise<AuthTokenBundle> {
    const user = await this.validateUserCredentials(email, password, ipAddress);
    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const { accessToken, expiresIn } = this.signAccessToken(user);
    const refreshToken = await this.issueRefreshToken(user.id, userAgent, ipAddress);

    await this.auditService.log({
      storeId: user.storeId,
      userId: user.id,
      action: 'AUTH_LOGIN_SUCCESS',
      entityType: 'User',
      entityId: user.id,
      ipAddress,
    });

    return { accessToken, refreshToken, expiresIn, user };
  }

  isQuickRoleLoginEnabled(): boolean {
    const val =
      this.configService.get<string>('ALLOW_QUICK_ROLE_LOGIN') ??
      process.env.ALLOW_QUICK_ROLE_LOGIN;
    return val === 'true';
  }

  async getQuickRoles() {
    if (!this.isQuickRoleLoginEnabled()) {
      return { enabled: false, roles: [] };
    }

    const activeUsers = await this.prisma.user.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'asc' },
      include: {
        roles: {
          include: { role: true },
        },
      },
    });

    const roleOrder = [
      'SUPER_ADMIN',
      'OWNER',
      'STORE_MANAGER',
      'ACCOUNTANT',
      'INVENTORY_MANAGER',
      'CASHIER',
      'SALES_EMPLOYEE',
    ];

    const byRole = new Map<
      string,
      {
        code: string;
        name: string;
        nameAr: string;
        userName: string;
        userNameAr: string;
        email: string;
      }
    >();

    for (const u of activeUsers) {
      for (const ur of u.roles) {
        if (!byRole.has(ur.role.code)) {
          byRole.set(ur.role.code, {
            code: ur.role.code,
            name: ur.role.name,
            nameAr: ur.role.nameAr,
            userName: u.fullName,
            userNameAr: u.fullNameAr,
            email: u.email,
          });
        }
      }
    }

    const roles = Array.from(byRole.values()).sort((a, b) => {
      const ia = roleOrder.indexOf(a.code);
      const ib = roleOrder.indexOf(b.code);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });

    return { enabled: true, roles };
  }

  async quickLogin(
    roleCode: string,
    userAgent?: string,
    ipAddress?: string
  ): Promise<AuthTokenBundle> {
    if (!this.isQuickRoleLoginEnabled()) {
      throw new ForbiddenException('Quick role login is disabled');
    }

    const normalizedRole = roleCode.trim().toUpperCase();
    const activeUsers = await this.prisma.user.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'asc' },
      include: {
        roles: {
          include: { role: true },
        },
      },
    });

    const matched = activeUsers.find((u) =>
      u.roles.some((ur) => ur.role.code === normalizedRole)
    );
    if (!matched) {
      throw new UnauthorizedException('No active user configured for this role');
    }

    const user = await this.mapUserWithPermissions(matched.id);
    if (!user) {
      throw new UnauthorizedException('User account is disabled');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const { accessToken, expiresIn } = this.signAccessToken(user);
    const refreshToken = await this.issueRefreshToken(user.id, userAgent, ipAddress);

    await this.auditService.log({
      storeId: user.storeId,
      userId: user.id,
      action: 'AUTH_QUICK_LOGIN_SUCCESS',
      entityType: 'User',
      entityId: user.id,
      afterData: { roleCode: normalizedRole },
      ipAddress,
    });

    return { accessToken, refreshToken, expiresIn, user };
  }

  async refresh(
    rawRefreshToken: string,
    userAgent?: string,
    ipAddress?: string
  ): Promise<AuthTokenBundle> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException('Refresh token required');
    }

    const tokenHash = this.hashRefreshToken(rawRefreshToken);
    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!existing) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Reuse detection: if a previously rotated/revoked token is replayed, revoke ALL sessions!
    if (existing.revokedAt !== null) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.auditService.log({
        storeId: existing.user.storeId,
        userId: existing.userId,
        action: 'AUTH_REFRESH_REUSE_DETECTED',
        entityType: 'RefreshToken',
        entityId: existing.id,
        ipAddress,
      });
      throw new UnauthorizedException('Session compromised; all sessions revoked');
    }

    if (existing.expiresAt < new Date()) {
      await this.prisma.refreshToken.update({
        where: { id: existing.id },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Refresh token expired');
    }

    const activeUser = await this.mapUserWithPermissions(existing.userId);
    if (!activeUser) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('User account is disabled');
    }

    // Rotate: revoke old token and issue new token
    const newRawRefresh = this.generateRawRefreshToken();
    const newHash = this.hashRefreshToken(newRawRefresh);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await this.prisma.$transaction([
      this.prisma.refreshToken.update({
        where: { id: existing.id },
        data: { revokedAt: new Date() },
      }),
      this.prisma.refreshToken.create({
        data: {
          userId: activeUser.id,
          tokenHash: newHash,
          expiresAt,
          userAgent: userAgent?.slice(0, 250),
          ipAddress: ipAddress?.slice(0, 60),
        },
      }),
    ]);

    const { accessToken, expiresIn } = this.signAccessToken(activeUser);

    return {
      accessToken,
      refreshToken: newRawRefresh,
      expiresIn,
      user: activeUser,
    };
  }

  async logout(rawRefreshToken: string | undefined, user: AuthenticatedUser, ipAddress?: string) {
    if (rawRefreshToken) {
      const tokenHash = this.hashRefreshToken(rawRefreshToken);
      await this.prisma.refreshToken.updateMany({
        where: { tokenHash, userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await this.auditService.log({
      storeId: user.storeId,
      userId: user.id,
      action: 'AUTH_LOGOUT',
      entityType: 'User',
      entityId: user.id,
      ipAddress,
    });

    return { message: 'Logged out successfully' };
  }

  async logoutAll(user: AuthenticatedUser, ipAddress?: string) {
    await this.prisma.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await this.auditService.log({
      storeId: user.storeId,
      userId: user.id,
      action: 'AUTH_LOGOUT_ALL',
      entityType: 'User',
      entityId: user.id,
      ipAddress,
    });

    return { message: 'All sessions revoked' };
  }

  async changePassword(
    user: AuthenticatedUser,
    currentPassword: string,
    newPassword: string,
    ipAddress?: string
  ) {
    const dbUser = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!dbUser || !dbUser.isActive) {
      throw new UnauthorizedException('Invalid session');
    }

    const valid = await this.verifyPassword(dbUser.passwordHash, currentPassword);
    if (!valid) {
      throw new BadRequestException('Current password is incorrect');
    }

    if (currentPassword === newPassword) {
      throw new BadRequestException('New password must differ from current password');
    }

    const newHash = await this.hashPassword(newPassword);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: newHash },
      }),
      // Revoke all existing refresh sessions on password change
      this.prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.auditService.log({
      storeId: user.storeId,
      userId: user.id,
      action: 'AUTH_PASSWORD_CHANGED',
      entityType: 'User',
      entityId: user.id,
      ipAddress,
    });

    return { message: 'Password updated successfully' };
  }
}

