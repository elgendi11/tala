import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../auth/auth.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import {
  CreateUserDto,
  ListUsersQueryDto,
  UpdateUserDto,
  UserShiftActivityQueryDto,
} from './dto/users.dto';

function toSafeUser(u: {
  id: string;
  storeId: string;
  email: string;
  fullName: string;
  fullNameAr: string;
  phone: string | null;
  isActive: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  roles: { role: { code: string; name: string; nameAr: string } }[];
}) {
  return {
    id: u.id,
    storeId: u.storeId,
    email: u.email,
    fullName: u.fullName,
    fullNameAr: u.fullNameAr,
    phone: u.phone,
    isActive: u.isActive,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
    roles: u.roles.map((r) => ({
      code: r.role.code,
      name: r.role.name,
      nameAr: r.role.nameAr,
    })),
  };
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly auditService: AuditService
  ) {}

  private normalizePerms(codes: string[]): Set<string> {
    return new Set(codes.map((c) => c.trim().replace('.', ':')));
  }

  private assertPermissionsWithinScope(
    actor: AuthenticatedUser,
    requiredPermissionCodes: string[],
    errorMessage = 'Cannot grant permissions beyond your own authorized scope'
  ) {
    if (actor.roles.includes('SUPER_ADMIN')) return;
    const actorPerms = this.normalizePerms(actor.permissions);
    for (const code of requiredPermissionCodes) {
      const normalized = code.trim().replace('.', ':');
      if (!actorPerms.has(normalized)) {
        throw new ForbiddenException(errorMessage);
      }
    }
  }

  private assertCanAssignRoles(
    actor: AuthenticatedUser,
    roles: { code: string; permissions?: { permission: { code: string } }[] }[]
  ) {
    const roleCodes = roles.map((r) => r.code);
    if (roleCodes.includes('SUPER_ADMIN') && !actor.roles.includes('SUPER_ADMIN')) {
      throw new ForbiddenException('Only SUPER_ADMIN can assign SUPER_ADMIN role');
    }
    if (
      roleCodes.includes('OWNER') &&
      !actor.roles.includes('SUPER_ADMIN') &&
      !actor.roles.includes('OWNER')
    ) {
      throw new ForbiddenException('Insufficient privileges to assign OWNER role');
    }

    const grantedPermissionCodes = roles.flatMap((r) =>
      (r.permissions ?? []).map((rp) => rp.permission.code)
    );
    this.assertPermissionsWithinScope(
      actor,
      grantedPermissionCodes,
      'Cannot assign roles granting permissions beyond your own authorized scope'
    );
  }

  private assertCanManageTargetUser(
    actor: AuthenticatedUser,
    target: {
      id: string;
      roles: {
        role: {
          code: string;
          permissions?: { permission: { code: string } }[];
        };
      }[];
    },
    action: 'credentials' | 'status' | 'roles' | 'sessions' | 'delete'
  ) {
    if (actor.roles.includes('SUPER_ADMIN')) return;

    const targetRoleCodes = target.roles.map((r) => r.role.code);
    if (targetRoleCodes.includes('SUPER_ADMIN')) {
      throw new ForbiddenException(`Only SUPER_ADMIN can modify ${action} of SUPER_ADMIN`);
    }
    if (targetRoleCodes.includes('OWNER') && !actor.roles.includes('OWNER')) {
      throw new ForbiddenException(`Insufficient privileges to modify ${action} of OWNER`);
    }

    if (target.id !== actor.id) {
      const targetPerms = target.roles.flatMap((r) =>
        (r.role.permissions ?? []).map((rp) => rp.permission.code)
      );
      this.assertPermissionsWithinScope(
        actor,
        targetPerms,
        `Cannot modify ${action} of a user with permissions beyond your own authorized scope`
      );
    }
  }

  async findAll(actor: AuthenticatedUser, query: ListUsersQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const search = query.search?.trim();

    const where = {
      storeId: actor.storeId,
      ...(search
        ? {
            OR: [
              { email: { contains: search, mode: 'insensitive' as const } },
              { fullName: { contains: search, mode: 'insensitive' as const } },
              { fullNameAr: { contains: search } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: { roles: { include: { role: true } } },
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      items: items.map(toSafeUser),
      meta: { page, limit, total },
    };
  }

  async findOne(actor: AuthenticatedUser, id: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, storeId: actor.storeId },
      include: { roles: { include: { role: true } } },
    });
    if (!user) throw new NotFoundException('User not found');
    return toSafeUser(user);
  }

  async create(actor: AuthenticatedUser, dto: CreateUserDto, ipAddress?: string) {
    const requestedCodes = Array.from(
      new Set(dto.roleCodes.map((c) => c.trim().toUpperCase()).filter(Boolean))
    );
    if (requestedCodes.length === 0) {
      throw new BadRequestException('At least one valid role code is required');
    }

    const roles = await this.prisma.role.findMany({
      where: { code: { in: requestedCodes } },
      include: { permissions: { include: { permission: true } } },
    });
    if (roles.length !== requestedCodes.length) {
      throw new BadRequestException('One or more invalid role codes');
    }

    this.assertCanAssignRoles(actor, roles);

    const normalizedEmail = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existing) {
      throw new ConflictException('Email already registered');
    }

    const passwordHash = await this.authService.hashPassword(dto.password);

    const created = await this.prisma.user.create({
      data: {
        storeId: actor.storeId,
        email: normalizedEmail,
        passwordHash,
        fullName: dto.fullName.trim(),
        fullNameAr: dto.fullNameAr.trim(),
        phone: dto.phone?.trim(),
        roles: {
          create: roles.map((r) => ({ roleId: r.id })),
        },
      },
      include: { roles: { include: { role: true } } },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'USER_CREATED',
      entityType: 'User',
      entityId: created.id,
      afterData: { email: created.email, roles: requestedCodes },
      ipAddress,
    });

    return toSafeUser(created);
  }

  async update(actor: AuthenticatedUser, id: string, dto: UpdateUserDto, ipAddress?: string) {
    const existing = await this.prisma.user.findFirst({
      where: { id, storeId: actor.storeId },
      include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
    });
    if (!existing) throw new NotFoundException('User not found');

    const changingCredentials = Boolean(dto.email || dto.password);
    if (changingCredentials) {
      this.assertCanManageTargetUser(actor, existing, 'credentials');
    } else if (
      existing.roles.some((r) => r.role.code === 'SUPER_ADMIN') &&
      !actor.roles.includes('SUPER_ADMIN')
    ) {
      throw new ForbiddenException('Only SUPER_ADMIN can update SUPER_ADMIN user');
    }

    let nextEmail: string | undefined;
    if (dto.email) {
      const normalized = dto.email.trim().toLowerCase();
      if (normalized !== existing.email) {
        const taken = await this.prisma.user.findUnique({ where: { email: normalized } });
        if (taken && taken.id !== id) {
          throw new ConflictException('Email already registered');
        }
        nextEmail = normalized;
      }
    }

    const nextPasswordHash = dto.password
      ? await this.authService.hashPassword(dto.password)
      : undefined;

    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id },
        data: {
          ...(nextEmail ? { email: nextEmail } : {}),
          ...(nextPasswordHash ? { passwordHash: nextPasswordHash } : {}),
          ...(dto.fullName ? { fullName: dto.fullName.trim() } : {}),
          ...(dto.fullNameAr ? { fullNameAr: dto.fullNameAr.trim() } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone?.trim() || null } : {}),
        },
        include: { roles: { include: { role: true } } },
      });

      if (nextEmail || nextPasswordHash) {
        await tx.refreshToken.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      return user;
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'USER_UPDATED',
      entityType: 'User',
      entityId: id,
      beforeData: {
        email: existing.email,
        fullName: existing.fullName,
        fullNameAr: existing.fullNameAr,
      },
      afterData: {
        email: updated.email,
        fullName: updated.fullName,
        fullNameAr: updated.fullNameAr,
        passwordReset: Boolean(nextPasswordHash),
      },
      ipAddress,
    });

    return toSafeUser(updated);
  }

  async updateStatus(
    actor: AuthenticatedUser,
    id: string,
    isActive: boolean,
    ipAddress?: string
  ) {
    if (actor.id === id && !isActive) {
      throw new ForbiddenException('Cannot deactivate your own account');
    }

    const target = await this.prisma.user.findFirst({
      where: { id, storeId: actor.storeId },
      include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
    });
    if (!target) throw new NotFoundException('User not found');

    this.assertCanManageTargetUser(actor, target, 'status');

    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id },
        data: { isActive },
        include: { roles: { include: { role: true } } },
      });

      if (!isActive) {
        await tx.refreshToken.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      return user;
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
      entityType: 'User',
      entityId: id,
      beforeData: { isActive: target.isActive },
      afterData: { isActive },
      ipAddress,
    });

    return toSafeUser(updated);
  }

  async updateRoles(
    actor: AuthenticatedUser,
    id: string,
    roleCodes: string[],
    ipAddress?: string
  ) {
    if (actor.id === id) {
      throw new ForbiddenException('Users cannot modify or elevate their own roles');
    }

    const requestedCodes = Array.from(
      new Set(roleCodes.map((c) => c.trim().toUpperCase()).filter(Boolean))
    );
    if (requestedCodes.length === 0) {
      throw new BadRequestException('At least one valid role code is required');
    }

    const target = await this.prisma.user.findFirst({
      where: { id, storeId: actor.storeId },
      include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
    });
    if (!target) throw new NotFoundException('User not found');

    this.assertCanManageTargetUser(actor, target, 'roles');

    const roles = await this.prisma.role.findMany({
      where: { code: { in: requestedCodes } },
      include: { permissions: { include: { permission: true } } },
    });
    if (roles.length !== requestedCodes.length) {
      throw new BadRequestException('One or more invalid role codes');
    }

    this.assertCanAssignRoles(actor, roles);

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.userRole.deleteMany({ where: { userId: id } });
      await tx.userRole.createMany({
        data: roles.map((r) => ({ userId: id, roleId: r.id })),
      });
      return tx.user.findUniqueOrThrow({
        where: { id },
        include: { roles: { include: { role: true } } },
      });
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'USER_ROLES_UPDATED',
      entityType: 'User',
      entityId: id,
      beforeData: { roles: target.roles.map((r) => r.role.code) },
      afterData: { roles: roleCodes },
      ipAddress,
    });

    return toSafeUser(updated);
  }

  async revokeSessions(actor: AuthenticatedUser, id: string, ipAddress?: string) {
    const target = await this.prisma.user.findFirst({
      where: { id, storeId: actor.storeId },
      include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
    });
    if (!target) throw new NotFoundException('User not found');

    this.assertCanManageTargetUser(actor, target, 'sessions');

    await this.prisma.refreshToken.updateMany({
      where: { userId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'USER_SESSIONS_REVOKED',
      entityType: 'User',
      entityId: id,
      ipAddress,
    });

    return { message: 'User sessions revoked' };
  }

  /** Delete a user if they have no historical sales or shift records. */
  async remove(actor: AuthenticatedUser, id: string, ipAddress?: string) {
    if (actor.id === id) {
      throw new ForbiddenException('Cannot delete your own account');
    }

    const target = await this.prisma.user.findFirst({
      where: { id, storeId: actor.storeId },
      include: {
        roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
        _count: {
          select: {
            salesInvoices: true,
            openedShifts: true,
            closedShifts: true,
            discountApprovals: true,
            createdOffers: true,
          },
        },
      },
    });
    if (!target) throw new NotFoundException('User not found');

    this.assertCanManageTargetUser(actor, target, 'delete');
    const targetRoles = target.roles.map((r) => r.role.code);

    const hasHistory =
      target._count.salesInvoices > 0 ||
      target._count.openedShifts > 0 ||
      target._count.closedShifts > 0 ||
      target._count.discountApprovals > 0 ||
      target._count.createdOffers > 0;

    if (hasHistory) {
      throw new ConflictException(
        'User has existing sales invoices or cash shift records; deactivate/block the account instead.'
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.auditLog.updateMany({ where: { userId: id }, data: { userId: null } });
      await tx.refreshToken.deleteMany({ where: { userId: id } });
      await tx.userRole.deleteMany({ where: { userId: id } });
      await tx.user.delete({ where: { id } });
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'USER_DELETED',
      entityType: 'User',
      entityId: id,
      beforeData: { email: target.email, fullName: target.fullName, roles: targetRoles },
      ipAddress,
    });

    return { deleted: true, id };
  }

  /** Return all audit operations performed by a user during their current or selected shift. */
  async getShiftActivity(
    actor: AuthenticatedUser,
    id: string,
    query: UserShiftActivityQueryDto
  ) {
    const target = await this.prisma.user.findFirst({
      where: { id, storeId: actor.storeId },
      include: { roles: { include: { role: true } } },
    });
    if (!target) throw new NotFoundException('User not found');

    const recentShifts = await this.prisma.cashShift.findMany({
      where: {
        storeId: actor.storeId,
        OR: [{ openedById: id }, { closedById: id }],
      },
      orderBy: { openedAt: 'desc' },
      take: 10,
      include: { cashRegister: { select: { id: true, name: true, nameAr: true } } },
    });

    const activeShift = query.shiftId
      ? recentShifts.find((s) => s.id === query.shiftId) ?? null
      : recentShifts[0] ?? null;

    const from = activeShift ? activeShift.openedAt : undefined;
    const to = activeShift?.closedAt ?? undefined;
    const dateFilter = from
      ? { createdAt: { gte: from, ...(to ? { lte: to } : {}) } }
      : {};

    const [logs, invoiceStats] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: {
          storeId: actor.storeId,
          userId: id,
          ...dateFilter,
        },
        orderBy: { createdAt: 'desc' },
        take: query.limit ?? 100,
      }),
      this.prisma.salesInvoice.aggregate({
        where: {
          storeId: actor.storeId,
          cashierId: id,
          ...dateFilter,
        },
        _count: { id: true },
        _sum: { grandTotal: true },
      }),
    ]);

    return {
      user: toSafeUser(target),
      shift: activeShift
        ? {
            id: activeShift.id,
            status: activeShift.status,
            openedAt: activeShift.openedAt,
            closedAt: activeShift.closedAt,
            registerName: activeShift.cashRegister.name,
            registerNameAr: activeShift.cashRegister.nameAr,
          }
        : null,
      shifts: recentShifts.map((s) => ({
        id: s.id,
        status: s.status,
        openedAt: s.openedAt,
        closedAt: s.closedAt,
        registerName: s.cashRegister.name,
        registerNameAr: s.cashRegister.nameAr,
      })),
      summary: {
        totalActions: logs.length,
        invoicesCount: invoiceStats._count?.id ?? 0,
        invoicesTotal: Number(invoiceStats._sum?.grandTotal ?? 0),
      },
      activities: logs.map((l) => ({
        id: l.id,
        action: l.action,
        entityType: l.entityType,
        entityId: l.entityId,
        beforeData: l.beforeData,
        afterData: l.afterData,
        ipAddress: l.ipAddress,
        createdAt: l.createdAt,
      })),
    };
  }
}

