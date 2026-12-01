import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { AuthenticatedUser } from '../decorators/current-user.decorator';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPerms = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredPerms || requiredPerms.length === 0) return true;

    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthenticatedUser | undefined;
    if (!user) throw new ForbiddenException('Access denied');

    // SUPER_ADMIN bypasses granular permission checks only if explicitly assigned SUPER_ADMIN role
    if (user.roles.includes('SUPER_ADMIN')) return true;

    const normalizedUserPerms = new Set(user.permissions.map((p) => p.replace('.', ':')));
    const hasAll = requiredPerms.every((perm) =>
      normalizedUserPerms.has(perm.replace('.', ':'))
    );
    if (!hasAll) {
      throw new ForbiddenException('Missing required permission');
    }
    return true;
  }
}

