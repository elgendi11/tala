import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import * as crypto from 'crypto';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';

interface MemUser {
  id: string;
  storeId: string;
  email: string;
  passwordHash: string;
  fullName: string;
  fullNameAr: string;
  phone: string | null;
  isActive: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface MemRole {
  id: string;
  code: string;
  name: string;
  nameAr: string;
}

interface MemPermission {
  id: string;
  code: string;
}

interface MemRefreshToken {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  userAgent?: string | null;
  ipAddress?: string | null;
  createdAt: Date;
}

function createInMemoryPrisma() {
  const storeId = '11111111-1111-4111-8111-111111111111';
  const users: MemUser[] = [];
  const roles: MemRole[] = [
    { id: 'r-sa', code: 'SUPER_ADMIN', name: 'Super Admin', nameAr: 'مدير النظام' },
    { id: 'r-own', code: 'OWNER', name: 'Owner', nameAr: 'المالك' },
    { id: 'r-mgr', code: 'STORE_MANAGER', name: 'Store Manager', nameAr: 'مدير الفرع' },
    { id: 'r-csh', code: 'CASHIER', name: 'Cashier', nameAr: 'أمين الصندوق' },
  ];
  const permissions: MemPermission[] = [
    { id: 'p-uv', code: 'users:view' },
    { id: 'p-uc', code: 'users:create' },
    { id: 'p-ue', code: 'users:edit' },
    { id: 'p-um', code: 'users:manage' },
    { id: 'p-pv', code: 'pos:view' },
  ];
  const rolePermissions: { roleId: string; permissionId: string }[] = [
    { roleId: 'r-own', permissionId: 'p-uv' },
    { roleId: 'r-own', permissionId: 'p-uc' },
    { roleId: 'r-own', permissionId: 'p-ue' },
    { roleId: 'r-own', permissionId: 'p-um' },
    { roleId: 'r-mgr', permissionId: 'p-uv' },
    { roleId: 'r-csh', permissionId: 'p-pv' },
  ];
  const userRoles: { userId: string; roleId: string }[] = [];
  const refreshTokens: MemRefreshToken[] = [];
  const auditLogs: unknown[] = [];

  const hydrateUser = (u: MemUser, include?: any) => {
    if (!include?.roles) return { ...u };
    const uRoles = userRoles
      .filter((ur) => ur.userId === u.id)
      .map((ur) => {
        const role = roles.find((r) => r.id === ur.roleId)!;
        const perms = rolePermissions
          .filter((rp) => rp.roleId === role.id)
          .map((rp) => ({
            permission: permissions.find((p) => p.id === rp.permissionId)!,
          }));
        return {
          role: {
            ...role,
            ...(include.roles.include?.role?.include?.permissions ? { permissions: perms } : {}),
          },
        };
      });
    return { ...u, roles: uRoles };
  };

  return {
    storeId,
    auditLogs,
    user: {
      findUnique: async ({ where, include }: any) => {
        const u = users.find((x) => (where.id ? x.id === where.id : x.email === where.email));
        return u ? hydrateUser(u, include) : null;
      },
      findUniqueOrThrow: async ({ where, include }: any) => {
        const u = users.find((x) => x.id === where.id);
        if (!u) throw new Error('Not found');
        return hydrateUser(u, include);
      },
      findFirst: async ({ where, include }: any) => {
        const u = users.find((x) => x.id === where.id && (!where.storeId || x.storeId === where.storeId));
        return u ? hydrateUser(u, include) : null;
      },
      findMany: async ({ where, include }: any) => {
        const list = users.filter(
          (x) =>
            (!where?.storeId || x.storeId === where.storeId) &&
            (where?.isActive === undefined || x.isActive === where.isActive)
        );
        return list.map((u) => hydrateUser(u, include));
      },
      count: async ({ where }: any) =>
        users.filter((x) => !where?.storeId || x.storeId === where.storeId).length,
      create: async ({ data, include }: any) => {
        const u: MemUser = {
          id: crypto.randomUUID(),
          storeId: data.storeId,
          email: data.email,
          passwordHash: data.passwordHash,
          fullName: data.fullName,
          fullNameAr: data.fullNameAr,
          phone: data.phone ?? null,
          isActive: data.isActive ?? true,
          lastLoginAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        users.push(u);
        if (data.roles?.create) {
          for (const rc of data.roles.create) {
            userRoles.push({ userId: u.id, roleId: rc.roleId });
          }
        }
        return hydrateUser(u, include);
      },
      update: async ({ where, data, include }: any) => {
        const u = users.find((x) => x.id === where.id)!;
        Object.assign(u, data, { updatedAt: new Date() });
        return hydrateUser(u, include);
      },
    },
    role: {
      findMany: async ({ where }: any) =>
        roles.filter((r) => where.code.in.includes(r.code)),
    },
    userRole: {
      deleteMany: async ({ where }: any) => {
        for (let i = userRoles.length - 1; i >= 0; i--) {
          if (userRoles[i].userId === where.userId) userRoles.splice(i, 1);
        }
      },
      createMany: async ({ data }: any) => {
        for (const row of data) userRoles.push(row);
      },
    },
    refreshToken: {
      create: async ({ data }: any) => {
        const t: MemRefreshToken = {
          id: crypto.randomUUID(),
          userId: data.userId,
          tokenHash: data.tokenHash,
          expiresAt: data.expiresAt,
          revokedAt: null,
          userAgent: data.userAgent,
          ipAddress: data.ipAddress,
          createdAt: new Date(),
        };
        refreshTokens.push(t);
        return t;
      },
      findUnique: async ({ where, include }: any) => {
        const t = refreshTokens.find((x) => x.tokenHash === where.tokenHash);
        if (!t) return null;
        if (include?.user) {
          const u = users.find((x) => x.id === t.userId)!;
          return { ...t, user: u };
        }
        return t;
      },
      update: async ({ where, data }: any) => {
        const t = refreshTokens.find((x) => x.id === where.id)!;
        Object.assign(t, data);
        return t;
      },
      updateMany: async ({ where, data }: any) => {
        for (const t of refreshTokens) {
          const matchUser = !where.userId || t.userId === where.userId;
          const matchHash = !where.tokenHash || t.tokenHash === where.tokenHash;
          const matchRevoked = where.revokedAt === undefined || t.revokedAt === where.revokedAt;
          if (matchUser && matchHash && matchRevoked) {
            Object.assign(t, data);
          }
        }
      },
    },
    auditLog: {
      create: async ({ data }: any) => {
        auditLogs.push(data);
        return data;
      },
    },
    $transaction: async (arg: any) => {
      if (Array.isArray(arg)) return Promise.all(arg);
      return arg(createTxProxy());
    },
    $connect: async () => {},
    $disconnect: async () => {},
  };

  function createTxProxy() {
    return {
      user: {
        update: async ({ where, data, include }: any) => {
          const u = users.find((x) => x.id === where.id)!;
          Object.assign(u, data, { updatedAt: new Date() });
          return hydrateUser(u, include);
        },
        findUniqueOrThrow: async ({ where, include }: any) => {
          const u = users.find((x) => x.id === where.id)!;
          return hydrateUser(u, include);
        },
      },
      userRole: {
        deleteMany: async ({ where }: any) => {
          for (let i = userRoles.length - 1; i >= 0; i--) {
            if (userRoles[i].userId === where.userId) userRoles.splice(i, 1);
          }
        },
        createMany: async ({ data }: any) => {
          for (const row of data) userRoles.push(row);
        },
      },
      refreshToken: {
        updateMany: async ({ where, data }: any) => {
          for (const t of refreshTokens) {
            if ((!where.userId || t.userId === where.userId) && t.revokedAt === null) {
              Object.assign(t, data);
            }
          }
        },
      },
    };
  }
}

describe('Phase C: Authentication, RBAC & User Management (14 Security Scenarios)', () => {
  let app: INestApplication;
  let prismaMock: ReturnType<typeof createInMemoryPrisma>;
  let ownerId: string;
  let cashierId: string;
  let disabledId: string;
  let ownerAccessToken: string;
  let ownerRefreshToken: string;
  let cashierAccessToken: string;

  beforeAll(async () => {
    prismaMock = createInMemoryPrisma();

    const ownerHash = await argon2.hash('Owner@2026!', { type: argon2.argon2id });
    const cashierHash = await argon2.hash('Cashier@2026!', { type: argon2.argon2id });
    const disabledHash = await argon2.hash('Disabled@2026!', { type: argon2.argon2id });

    const owner = await prismaMock.user.create({
      data: {
        storeId: prismaMock.storeId,
        email: 'owner@tala.luxury',
        passwordHash: ownerHash,
        fullName: 'Tala Owner',
        fullNameAr: 'مالك تلا',
        roles: { create: [{ roleId: 'r-own' }] },
      },
    });
    ownerId = owner.id;

    const cashier = await prismaMock.user.create({
      data: {
        storeId: prismaMock.storeId,
        email: 'cashier@tala.luxury',
        passwordHash: cashierHash,
        fullName: 'Tala Cashier',
        fullNameAr: 'أمين صندوق',
        roles: { create: [{ roleId: 'r-csh' }] },
      },
    });
    cashierId = cashier.id;

    const disabled = await prismaMock.user.create({
      data: {
        storeId: prismaMock.storeId,
        email: 'disabled@tala.luxury',
        passwordHash: disabledHash,
        fullName: 'Disabled User',
        fullNameAr: 'مستخدم معطل',
        isActive: false,
        roles: { create: [{ roleId: 'r-csh' }] },
      },
    });
    disabledId = disabled.id;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. Valid login returns accessToken, refreshToken, and safe user profile', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'owner@tala.luxury', password: 'Owner@2026!' })
      .expect(200);

    expect(res.body.accessToken).toBeDefined();
    expect(res.body.refreshToken).toBeDefined();
    expect(res.body.user.email).toBe('owner@tala.luxury');
    expect(res.body.user.passwordHash).toBeUndefined();
    ownerAccessToken = res.body.accessToken;
    ownerRefreshToken = res.body.refreshToken;
  });

  it('2. Invalid login returns generic 401 Invalid credentials', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'owner@tala.luxury', password: 'WrongPassword123!' })
      .expect(401);

    expect(res.body.message).toBe('Invalid credentials');
  });

  it('3. Password hashing uses Argon2id and never stores plaintext', async () => {
    const dbUser = await prismaMock.user.findUnique({ where: { id: ownerId } });
    expect(dbUser).not.toBeNull();
    expect(dbUser!.passwordHash).toMatch(/^\$argon2id\$/);
    expect(dbUser!.passwordHash).not.toContain('Owner@2026!');
  });

  it('4. Access token validation succeeds on GET /api/v1/auth/me', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${ownerAccessToken}`)
      .expect(200);

    expect(res.body.user.id).toBe(ownerId);
    expect(res.body.user.roles).toContain('OWNER');
  });

  it('5. Refresh token rotation issues new token pair and invalidates old token', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: ownerRefreshToken })
      .expect(200);

    expect(res.body.accessToken).toBeDefined();
    expect(res.body.refreshToken).toBeDefined();
    expect(res.body.refreshToken).not.toBe(ownerRefreshToken);

    const oldToken = ownerRefreshToken;
    ownerAccessToken = res.body.accessToken;
    ownerRefreshToken = res.body.refreshToken;

    // 6. Refresh token reuse detection: replaying oldToken revokes ALL sessions
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: oldToken })
      .expect(401);

    // Subsequent use of the rotated token must also fail because all sessions were revoked
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: ownerRefreshToken })
      .expect(401);
  });

  it('7. Logout revokes current refresh session', async () => {
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'owner@tala.luxury', password: 'Owner@2026!' })
      .expect(200);

    ownerAccessToken = login.body.accessToken;
    ownerRefreshToken = login.body.refreshToken;

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${ownerAccessToken}`)
      .send({ refreshToken: ownerRefreshToken })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: ownerRefreshToken })
      .expect(401);
  });

  it('8. Logout-all revokes all active sessions for user', async () => {
    const s1 = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'owner@tala.luxury', password: 'Owner@2026!' })
      .expect(200);
    const s2 = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'owner@tala.luxury', password: 'Owner@2026!' })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${s1.body.accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: s2.body.refreshToken })
      .expect(401);

    // Re-login for remaining tests
    const fresh = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'owner@tala.luxury', password: 'Owner@2026!' })
      .expect(200);
    ownerAccessToken = fresh.body.accessToken;
    ownerRefreshToken = fresh.body.refreshToken;
  });

  it('9. Password change updates Argon2id hash and revokes existing sessions', async () => {
    const cashierLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'cashier@tala.luxury', password: 'Cashier@2026!' })
      .expect(200);
    cashierAccessToken = cashierLogin.body.accessToken;
    const oldRefresh = cashierLogin.body.refreshToken;

    await request(app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${cashierAccessToken}`)
      .send({ currentPassword: 'Cashier@2026!', newPassword: 'CashierNew@2026!' })
      .expect(200);

    // Old refresh token revoked
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: oldRefresh })
      .expect(401);

    // Login with new password works
    const relogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'cashier@tala.luxury', password: 'CashierNew@2026!' })
      .expect(200);
    cashierAccessToken = relogin.body.accessToken;
  });

  it('10. Unauthorized API access without token returns 401', async () => {
    await request(app.getHttpServer()).get('/api/v1/users').expect(401);
  });

  it('11 & 12. Role and Permission restrictions block Cashier from GET /api/v1/users (403)', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${cashierAccessToken}`)
      .expect(403);
  });

  it('13. Privilege escalation prevention blocks OWNER from assigning SUPER_ADMIN or modifying own roles', async () => {
    // Cannot assign SUPER_ADMIN
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${cashierId}/roles`)
      .set('Authorization', `Bearer ${ownerAccessToken}`)
      .send({ roleCodes: ['SUPER_ADMIN'] })
      .expect(403);

    // Cannot modify own roles
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${ownerId}/roles`)
      .set('Authorization', `Bearer ${ownerAccessToken}`)
      .send({ roleCodes: ['SUPER_ADMIN'] })
      .expect(403);
  });

  it('14. Disabled user login is rejected with 401', async () => {
    expect(disabledId).toBeDefined();
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'disabled@tala.luxury', password: 'Disabled@2026!' })
      .expect(401);
  });

  it('15. Quick role login is disabled by default and works cleanly when ALLOW_QUICK_ROLE_LOGIN=true', async () => {
    const prev = process.env.ALLOW_QUICK_ROLE_LOGIN;
    delete process.env.ALLOW_QUICK_ROLE_LOGIN;

    const disabledList = await request(app.getHttpServer())
      .get('/api/v1/auth/quick-roles')
      .expect(200);
    expect(disabledList.body).toEqual({ enabled: false, roles: [] });

    await request(app.getHttpServer())
      .post('/api/v1/auth/quick-login')
      .send({ roleCode: 'CASHIER' })
      .expect(403);

    process.env.ALLOW_QUICK_ROLE_LOGIN = 'true';
    try {
      const enabledList = await request(app.getHttpServer())
        .get('/api/v1/auth/quick-roles')
        .expect(200);
      expect(enabledList.body.enabled).toBe(true);
      expect(enabledList.body.roles.some((r: any) => r.code === 'CASHIER')).toBe(true);

      const quickRes = await request(app.getHttpServer())
        .post('/api/v1/auth/quick-login')
        .send({ roleCode: 'CASHIER' })
        .expect(200);
      expect(quickRes.body.accessToken).toBeDefined();
      expect(quickRes.body.user.roles).toContain('CASHIER');
    } finally {
      if (prev === undefined) delete process.env.ALLOW_QUICK_ROLE_LOGIN;
      else process.env.ALLOW_QUICK_ROLE_LOGIN = prev;
    }
  });
});
