import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import * as crypto from 'crypto';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';

function createUsersPrismaMock() {
  const storeId = '11111111-1111-4111-8111-111111111111';
  const users: any[] = [];
  const ROLE_SA = '00000000-0000-4000-8000-000000000001';
  const ROLE_OWN = '00000000-0000-4000-8000-000000000002';
  const ROLE_MGR = '00000000-0000-4000-8000-000000000003';
  const ROLE_FIN = '00000000-0000-4000-8000-000000000004';
  const ROLE_CSH = '00000000-0000-4000-8000-000000000005';
  const roles: any[] = [
    { id: ROLE_SA, code: 'SUPER_ADMIN', name: 'Super Admin', nameAr: 'مدير النظام', description: null, isSystem: true, createdAt: new Date(), updatedAt: new Date() },
    { id: ROLE_OWN, code: 'OWNER', name: 'Owner', nameAr: 'المالك', description: null, isSystem: true, createdAt: new Date(), updatedAt: new Date() },
    { id: ROLE_MGR, code: 'LIMITED_MANAGER', name: 'Limited Manager', nameAr: 'مدير محدود', description: null, isSystem: false, createdAt: new Date(), updatedAt: new Date() },
    { id: ROLE_FIN, code: 'FINANCE_APPROVER', name: 'Finance Approver', nameAr: 'معتمد مالي', description: null, isSystem: false, createdAt: new Date(), updatedAt: new Date() },
    { id: ROLE_CSH, code: 'CASHIER', name: 'Cashier', nameAr: 'أمين صندوق', description: null, isSystem: true, createdAt: new Date(), updatedAt: new Date() },
  ];
  const permissions: any[] = [
    { id: 'p-uv', code: 'users:view', module: 'users', action: 'view' },
    { id: 'p-uc', code: 'users:create', module: 'users', action: 'create' },
    { id: 'p-ue', code: 'users:edit', module: 'users', action: 'edit' },
    { id: 'p-um', code: 'users:manage', module: 'users', action: 'manage' },
    { id: 'p-pv', code: 'pos:view', module: 'pos', action: 'view' },
    { id: 'p-ea', code: 'expenses:approve', module: 'expenses', action: 'approve' },
  ];
  const rolePermissions: { roleId: string; permissionId: string }[] = [
    // OWNER has users:* + pos:view
    { roleId: ROLE_OWN, permissionId: 'p-uv' },
    { roleId: ROLE_OWN, permissionId: 'p-uc' },
    { roleId: ROLE_OWN, permissionId: 'p-ue' },
    { roleId: ROLE_OWN, permissionId: 'p-um' },
    { roleId: ROLE_OWN, permissionId: 'p-pv' },
    // LIMITED_MANAGER has users:* + pos:view, NOT expenses:approve
    { roleId: ROLE_MGR, permissionId: 'p-uv' },
    { roleId: ROLE_MGR, permissionId: 'p-uc' },
    { roleId: ROLE_MGR, permissionId: 'p-ue' },
    { roleId: ROLE_MGR, permissionId: 'p-um' },
    { roleId: ROLE_MGR, permissionId: 'p-pv' },
    // FINANCE_APPROVER has expenses:approve (beyond LIMITED_MANAGER scope)
    { roleId: ROLE_FIN, permissionId: 'p-uv' },
    { roleId: ROLE_FIN, permissionId: 'p-ea' },
    // CASHIER has only pos:view
    { roleId: ROLE_CSH, permissionId: 'p-pv' },
  ];
  const userRoles: { userId: string; roleId: string }[] = [];
  const refreshTokens: any[] = [];
  const auditLogs: any[] = [];

  const hydrateRole = (role: any) => ({
    ...role,
    permissions: rolePermissions
      .filter((rp) => rp.roleId === role.id)
      .map((rp) => ({
        permission: permissions.find((p) => p.id === rp.permissionId)!,
      })),
    _count: { users: userRoles.filter((ur) => ur.roleId === role.id).length },
  });

  const hydrateUser = (u: any) => ({
    ...u,
    roles: userRoles
      .filter((ur) => ur.userId === u.id)
      .map((ur) => ({
        role: hydrateRole(roles.find((r) => r.id === ur.roleId)!),
      })),
    _count: {
      salesInvoices: 0,
      openedShifts: 0,
      closedShifts: 0,
      discountApprovals: 0,
      createdOffers: 0,
    },
  });

  const db: any = {
    storeId,
    user: {
      findUnique: async ({ where }: any) => {
        const u = users.find((x) => (where.id ? x.id === where.id : x.email === where.email));
        return u ? hydrateUser(u) : null;
      },
      findUniqueOrThrow: async ({ where }: any) => {
        const u = users.find((x) => x.id === where.id);
        if (!u) throw new Error('Not found');
        return hydrateUser(u);
      },
      findFirst: async ({ where }: any) => {
        const u = users.find(
          (x) => x.id === where.id && (!where.storeId || x.storeId === where.storeId)
        );
        return u ? hydrateUser(u) : null;
      },
      findMany: async ({ where }: any) =>
        users.filter((x) => !where?.storeId || x.storeId === where.storeId).map(hydrateUser),
      count: async ({ where }: any) =>
        users.filter((x) => !where?.storeId || x.storeId === where.storeId).length,
      create: async ({ data }: any) => {
        const u = {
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
          for (const rc of data.roles.create) userRoles.push({ userId: u.id, roleId: rc.roleId });
        }
        return hydrateUser(u);
      },
      update: async ({ where, data }: any) => {
        const u = users.find((x) => x.id === where.id)!;
        Object.assign(u, data, { updatedAt: new Date() });
        return hydrateUser(u);
      },
      delete: async ({ where }: any) => {
        const idx = users.findIndex((x) => x.id === where.id);
        if (idx >= 0) users.splice(idx, 1);
      },
    },
    role: {
      findMany: async ({ where }: any = {}) =>
        roles
          .filter((r) => !where?.code?.in || where.code.in.includes(r.code))
          .map(hydrateRole),
      findUnique: async ({ where }: any) => {
        const r = roles.find((x) => (where.id ? x.id === where.id : x.code === where.code));
        return r ? hydrateRole(r) : null;
      },
      create: async ({ data }: any) => {
        const r = {
          id: crypto.randomUUID(),
          code: data.code,
          name: data.name,
          nameAr: data.nameAr,
          description: data.description ?? null,
          isSystem: Boolean(data.isSystem),
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        roles.push(r);
        if (data.permissions?.create) {
          for (const p of data.permissions.create) {
            rolePermissions.push({ roleId: r.id, permissionId: p.permissionId });
          }
        }
        return hydrateRole(r);
      },
      update: async ({ where, data }: any) => {
        const r = roles.find((x) => x.id === where.id)!;
        Object.assign(r, data, { updatedAt: new Date() });
        return hydrateRole(r);
      },
    },
    permission: {
      findMany: async ({ where }: any = {}) =>
        permissions.filter((p) => !where?.code?.in || where.code.in.includes(p.code)),
    },
    rolePermission: {
      deleteMany: async ({ where }: any) => {
        for (let i = rolePermissions.length - 1; i >= 0; i--) {
          if (rolePermissions[i].roleId === where.roleId) rolePermissions.splice(i, 1);
        }
      },
      createMany: async ({ data }: any) => {
        for (const row of data) rolePermissions.push(row);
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
      create: async ({ data }: any) => {
        const rt = { id: crypto.randomUUID(), ...data, revokedAt: null, createdAt: new Date() };
        refreshTokens.push(rt);
        return rt;
      },
      updateMany: async ({ where, data }: any) => {
        for (const rt of refreshTokens) {
          if (rt.userId === where.userId && rt.revokedAt === null) rt.revokedAt = data.revokedAt;
        }
      },
      deleteMany: async ({ where }: any) => {
        for (let i = refreshTokens.length - 1; i >= 0; i--) {
          if (refreshTokens[i].userId === where.userId) refreshTokens.splice(i, 1);
        }
      },
    },
    auditLog: {
      create: async ({ data }: any) => {
        auditLogs.push(data);
        return data;
      },
      updateMany: async () => {},
    },
    $transaction: async (arg: any) => (Array.isArray(arg) ? Promise.all(arg) : arg(db)),
    $connect: async () => {},
    $disconnect: async () => {},
  };

  return db;
}

describe('TALA-USR-001: User & Role Permission Enforcement', () => {
  let app: INestApplication;
  let prismaMock: ReturnType<typeof createUsersPrismaMock>;
  let superToken: string;
  let ownerToken: string;
  let ownerId: string;
  let limitedMgrToken: string;
  let cashierToken: string;
  let cashierId: string;
  let financeUserId: string;

  beforeAll(async () => {
    prismaMock = createUsersPrismaMock();
    const passHash = await argon2.hash('Pass@2026!', { type: argon2.argon2id });

    await prismaMock.user.create({
      data: {
        storeId: prismaMock.storeId,
        email: 'sa@tala.luxury',
        passwordHash: passHash,
        fullName: 'Super Admin',
        fullNameAr: 'مدير عام',
        roles: { create: [{ roleId: '00000000-0000-4000-8000-000000000001' }] },
      },
    });
    const owner = await prismaMock.user.create({
      data: {
        storeId: prismaMock.storeId,
        email: 'owner@tala.luxury',
        passwordHash: passHash,
        fullName: 'Store Owner',
        fullNameAr: 'المالك',
        roles: { create: [{ roleId: '00000000-0000-4000-8000-000000000002' }] },
      },
    });
    ownerId = owner.id;

    await prismaMock.user.create({
      data: {
        storeId: prismaMock.storeId,
        email: 'mgr@tala.luxury',
        passwordHash: passHash,
        fullName: 'Limited Manager',
        fullNameAr: 'مدير محدود',
        roles: { create: [{ roleId: '00000000-0000-4000-8000-000000000003' }] },
      },
    });

    const fin = await prismaMock.user.create({
      data: {
        storeId: prismaMock.storeId,
        email: 'fin@tala.luxury',
        passwordHash: passHash,
        fullName: 'Finance Approver',
        fullNameAr: 'معتمد مالي',
        roles: { create: [{ roleId: '00000000-0000-4000-8000-000000000004' }] },
      },
    });
    financeUserId = fin.id;

    const csh = await prismaMock.user.create({
      data: {
        storeId: prismaMock.storeId,
        email: 'cashier@tala.luxury',
        passwordHash: passHash,
        fullName: 'Cashier',
        fullNameAr: 'أمين صندوق',
        roles: { create: [{ roleId: '00000000-0000-4000-8000-000000000005' }] },
      },
    });
    cashierId = csh.id;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    const login = async (email: string) =>
      (await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password: 'Pass@2026!' }).expect(200))
        .body.accessToken;

    superToken = await login('sa@tala.luxury');
    ownerToken = await login('owner@tala.luxury');
    limitedMgrToken = await login('mgr@tala.luxury');
    cashierToken = await login('cashier@tala.luxury');
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects unauthenticated and unauthorized user management requests directly at the API (401/403)', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/users')
      .send({ email: 'new@tala.luxury', password: 'Pass@2026!', fullName: 'X', fullNameAr: 'س', roleCodes: ['CASHIER'] })
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ email: 'new@tala.luxury', password: 'Pass@2026!', fullName: 'X', fullNameAr: 'س', roleCodes: ['CASHIER'] })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/users/${cashierId}`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ fullName: 'Hacked' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/users/${cashierId}/status`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ isActive: false })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/users/${cashierId}/roles`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ roleCodes: ['OWNER'] })
      .expect(403);
  });

  it('blocks privilege escalation: cannot create user or update roles beyond actor permission scope', async () => {
    // LIMITED_MANAGER lacks expenses:approve -> cannot create user with FINANCE_APPROVER role
    await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${limitedMgrToken}`)
      .send({
        email: 'escalate@tala.luxury',
        password: 'Pass@2026!',
        fullName: 'Escalated',
        fullNameAr: 'متصعد',
        roleCodes: ['FINANCE_APPROVER'],
      })
      .expect(403);

    // LIMITED_MANAGER cannot assign OWNER or SUPER_ADMIN
    await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${limitedMgrToken}`)
      .send({
        email: 'own2@tala.luxury',
        password: 'Pass@2026!',
        fullName: 'Fake Owner',
        fullNameAr: 'مالك مزيف',
        roleCodes: ['OWNER'],
      })
      .expect(403);

    // LIMITED_MANAGER cannot elevate cashier to FINANCE_APPROVER
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${cashierId}/roles`)
      .set('Authorization', `Bearer ${limitedMgrToken}`)
      .send({ roleCodes: ['FINANCE_APPROVER'] })
      .expect(403);

    // LIMITED_MANAGER cannot reset OWNER password or block OWNER or alter FINANCE_APPROVER
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${ownerId}`)
      .set('Authorization', `Bearer ${limitedMgrToken}`)
      .send({ password: 'NewPass@2026!' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/users/${ownerId}/status`)
      .set('Authorization', `Bearer ${limitedMgrToken}`)
      .send({ isActive: false })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/users/${financeUserId}/revoke-sessions`)
      .set('Authorization', `Bearer ${limitedMgrToken}`)
      .expect(403);

    // LIMITED_MANAGER cannot create a custom role granting expenses:approve or edit own role
    await request(app.getHttpServer())
      .post('/api/v1/roles')
      .set('Authorization', `Bearer ${limitedMgrToken}`)
      .send({
        code: 'ROGUE_FIN',
        name: 'Rogue Finance',
        nameAr: 'دور غير مصرح',
        permissionCodes: ['expenses:approve'],
      })
      .expect(403);

    await request(app.getHttpServer())
      .patch('/api/v1/roles/00000000-0000-4000-8000-000000000003')
      .set('Authorization', `Bearer ${limitedMgrToken}`)
      .send({ permissionCodes: ['users:view', 'expenses:approve'] })
      .expect(403);

    await request(app.getHttpServer())
      .patch('/api/v1/roles/00000000-0000-4000-8000-000000000004')
      .set('Authorization', `Bearer ${limitedMgrToken}`)
      .send({ permissionCodes: ['users:view', 'expenses:approve'] })
      .expect(403);
  });

  it('preserves authorized user creation, editing, and role assignment within scope', async () => {
    // LIMITED_MANAGER can create a CASHIER (pos:view is within scope)
    const created = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${limitedMgrToken}`)
      .send({
        email: 'cashier2@tala.luxury',
        password: 'Pass@2026!',
        fullName: 'Cashier Two',
        fullNameAr: 'كاشير ٢',
        roleCodes: ['CASHIER'],
      })
      .expect(201);
    expect(created.body.roles[0].code).toBe('CASHIER');

    // OWNER can update Cashier Two's profile and assign LIMITED_MANAGER
    const updated = await request(app.getHttpServer())
      .patch(`/api/v1/users/${created.body.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ fullName: 'Cashier Two Updated' })
      .expect(200);
    expect(updated.body.fullName).toBe('Cashier Two Updated');

    const rolesRes = await request(app.getHttpServer())
      .patch(`/api/v1/users/${created.body.id}/roles`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ roleCodes: ['LIMITED_MANAGER'] })
      .expect(200);
    expect(rolesRes.body.roles[0].code).toBe('LIMITED_MANAGER');

    // SUPER_ADMIN retains full authority including assigning FINANCE_APPROVER
    const superAssigned = await request(app.getHttpServer())
      .patch(`/api/v1/users/${created.body.id}/roles`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ roleCodes: ['FINANCE_APPROVER'] })
      .expect(200);
    expect(superAssigned.body.roles[0].code).toBe('FINANCE_APPROVER');
  });
});
