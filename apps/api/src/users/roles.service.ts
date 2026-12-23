import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { CreateRoleDto, UpdateRoleDto } from './dto/users.dto';

function toSafeRole(r: {
  id: string;
  code: string;
  name: string;
  nameAr: string;
  description: string | null;
  isSystem: boolean;
  createdAt: Date;
  updatedAt: Date;
  permissions: { permission: { id: string; code: string; module: string; action: string } }[];
  _count?: { users: number };
}) {
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    nameAr: r.nameAr,
    description: r.description,
    isSystem: r.isSystem,
    usersCount: r._count?.users ?? 0,
    permissions: r.permissions.map((p) => ({
      id: p.permission.id,
      code: p.permission.code,
      module: p.permission.module,
      action: p.permission.action,
    })),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService
  ) {}

  /** List all roles with their permissions and assigned user count. */
  async findAll() {
    const roles = await this.prisma.role.findMany({
      orderBy: [{ isSystem: 'desc' }, { createdAt: 'asc' }],
      include: {
        permissions: { include: { permission: true } },
        _count: { select: { users: true } },
      },
    });
    return { items: roles.map(toSafeRole) };
  }

  /** List all system permissions available for assignment. */
  async listPermissions() {
    const permissions = await this.prisma.permission.findMany({
      orderBy: [{ module: 'asc' }, { action: 'asc' }],
    });
    return { items: permissions };
  }

  private assertPermissionsWithinScope(actor: AuthenticatedUser, permissionCodes: string[]) {
    if (actor.roles.includes('SUPER_ADMIN')) return;
    const actorPerms = new Set(actor.permissions.map((c) => c.trim().replace('.', ':')));
    for (const code of permissionCodes) {
      if (!actorPerms.has(code.trim().replace('.', ':'))) {
        throw new ForbiddenException('Cannot grant permissions beyond your own authorized scope');
      }
    }
  }

  /** Create a new custom role with selected permissions. */
  async create(actor: AuthenticatedUser, dto: CreateRoleDto, ipAddress?: string) {
    const normalizedCode = dto.code.trim().toUpperCase();
    if (normalizedCode === 'SUPER_ADMIN' || normalizedCode === 'OWNER') {
      throw new ForbiddenException('Reserved role code');
    }

    const existing = await this.prisma.role.findUnique({ where: { code: normalizedCode } });
    if (existing) {
      throw new ConflictException('Role code already exists');
    }

    const uniqueCodes = Array.from(new Set(dto.permissionCodes));
    this.assertPermissionsWithinScope(actor, uniqueCodes);
    const permissions = uniqueCodes.length
      ? await this.prisma.permission.findMany({ where: { code: { in: uniqueCodes } } })
      : [];
    if (permissions.length !== uniqueCodes.length) {
      throw new BadRequestException('One or more invalid permission codes');
    }

    const created = await this.prisma.role.create({
      data: {
        code: normalizedCode,
        name: dto.name.trim(),
        nameAr: dto.nameAr.trim(),
        description: dto.description?.trim() || null,
        isSystem: false,
        permissions: {
          create: permissions.map((p) => ({ permissionId: p.id })),
        },
      },
      include: {
        permissions: { include: { permission: true } },
        _count: { select: { users: true } },
      },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'ROLE_CREATED',
      entityType: 'Role',
      entityId: created.id,
      afterData: { code: created.code, permissions: uniqueCodes },
      ipAddress,
    });

    return toSafeRole(created);
  }

  /** Update a role's metadata and permission assignments. */
  async update(actor: AuthenticatedUser, id: string, dto: UpdateRoleDto, ipAddress?: string) {
    const existing = await this.prisma.role.findUnique({
      where: { id },
      include: { permissions: { include: { permission: true } } },
    });
    if (!existing) throw new NotFoundException('Role not found');

    if (existing.code === 'SUPER_ADMIN' && !actor.roles.includes('SUPER_ADMIN')) {
      throw new ForbiddenException('Only SUPER_ADMIN can modify SUPER_ADMIN role');
    }
    if (existing.code === 'OWNER' && !actor.roles.includes('SUPER_ADMIN') && !actor.roles.includes('OWNER')) {
      throw new ForbiddenException('Insufficient privileges to modify OWNER role');
    }
    if (actor.roles.includes(existing.code) && !actor.roles.includes('SUPER_ADMIN')) {
      throw new ForbiddenException('Cannot modify permissions of your own role');
    }

    let permissionIds: string[] | undefined;
    if (dto.permissionCodes !== undefined) {
      const uniqueCodes = Array.from(new Set(dto.permissionCodes));
      this.assertPermissionsWithinScope(actor, uniqueCodes);
      const permissions = uniqueCodes.length
        ? await this.prisma.permission.findMany({ where: { code: { in: uniqueCodes } } })
        : [];
      if (permissions.length !== uniqueCodes.length) {
        throw new BadRequestException('One or more invalid permission codes');
      }
      permissionIds = permissions.map((p) => p.id);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (permissionIds !== undefined) {
        await tx.rolePermission.deleteMany({ where: { roleId: id } });
        if (permissionIds.length > 0) {
          await tx.rolePermission.createMany({
            data: permissionIds.map((permissionId) => ({ roleId: id, permissionId })),
          });
        }
      }

      return tx.role.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.nameAr !== undefined ? { nameAr: dto.nameAr.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
        },
        include: {
          permissions: { include: { permission: true } },
          _count: { select: { users: true } },
        },
      });
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'ROLE_UPDATED',
      entityType: 'Role',
      entityId: id,
      beforeData: {
        name: existing.name,
        permissions: existing.permissions.map((p) => p.permission.code),
      },
      afterData: {
        name: updated.name,
        permissions: updated.permissions.map((p) => p.permission.code),
      },
      ipAddress,
    });

    return toSafeRole(updated);
  }

  /** Delete a custom role if no users are assigned to it. */
  async remove(actor: AuthenticatedUser, id: string, ipAddress?: string) {
    const existing = await this.prisma.role.findUnique({
      where: { id },
      include: { _count: { select: { users: true } } },
    });
    if (!existing) throw new NotFoundException('Role not found');
    if (existing.isSystem) {
      throw new ForbiddenException('System roles cannot be deleted');
    }
    if (existing._count.users > 0) {
      throw new ConflictException('Reassign users from this role before deleting it');
    }

    await this.prisma.role.delete({ where: { id } });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'ROLE_DELETED',
      entityType: 'Role',
      entityId: id,
      beforeData: { code: existing.code, name: existing.name },
      ipAddress,
    });

    return { deleted: true, id };
  }
}
