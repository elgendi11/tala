import * as argon2 from 'argon2';
import { bootstrapSuperAdmin } from './bootstrap-admin.helper';

describe('One-Time SUPER_ADMIN CLI Bootstrap', () => {
  const buildPrismaMock = (initialState?: { existingAdmins?: number; existingEmail?: boolean }) => {
    const state = {
      users: [] as any[],
      userRoles: [] as any[],
      auditLogs: [] as any[],
      existingAdmins: initialState?.existingAdmins ?? 0,
      existingEmail: initialState?.existingEmail ?? false,
    };

    const tx = {
      store: {
        findUnique: async ({ where }: any) =>
          where.code === 'CAI-01' ? { id: 'store-cai-01', code: 'CAI-01' } : null,
      },
      role: {
        findUnique: async ({ where }: any) =>
          where.code === 'SUPER_ADMIN' ? { id: 'role-super-admin', code: 'SUPER_ADMIN' } : null,
      },
      user: {
        count: async () => state.existingAdmins,
        findUnique: async ({ where }: any) =>
          state.existingEmail || state.users.some((u) => u.email === where.email)
            ? { id: 'existing-id', email: where.email }
            : null,
        create: async ({ data }: any) => {
          const user = { id: 'u-bootstrapped-1', ...data };
          state.users.push(user);
          state.existingAdmins += 1;
          return user;
        },
      },
      auditLog: {
        create: async ({ data }: any) => {
          state.auditLogs.push(data);
          return data;
        },
      },
    };

    const prisma: any = {
      $transaction: async (fn: (client: any) => Promise<any>) => fn(tx),
      state,
    };
    return prisma;
  };

  it('rejects weak passwords before hashing or querying', async () => {
    const prisma = buildPrismaMock();
    await expect(
      bootstrapSuperAdmin(prisma, {
        email: 'owner@tala.store',
        fullName: 'Store Owner',
        password: 'weak',
      })
    ).rejects.toThrow(/security policy/i);
    expect(prisma.state.users).toHaveLength(0);
    expect(prisma.state.auditLogs).toHaveLength(0);
  });

  it('creates one SUPER_ADMIN with Argon2id hash, writes audit log, and fails safely on repeated execution', async () => {
    const prisma = buildPrismaMock();
    const res = await bootstrapSuperAdmin(prisma, {
      email: 'Owner@Tala.Store',
      fullName: 'Store Owner',
      fullNameAr: 'مالك المتجر',
      password: 'Pilot#Strong2026!',
    });

    expect(res).toEqual({
      userId: 'u-bootstrapped-1',
      storeId: 'store-cai-01',
      storeCode: 'CAI-01',
      email: 'owner@tala.store',
      role: 'SUPER_ADMIN',
    });

    expect(prisma.state.users).toHaveLength(1);
    const createdUser = prisma.state.users[0];
    expect(createdUser.passwordHash).toMatch(/^\$argon2id\$/);
    await expect(argon2.verify(createdUser.passwordHash, 'Pilot#Strong2026!')).resolves.toBe(true);

    expect(prisma.state.auditLogs).toHaveLength(1);
    expect(prisma.state.auditLogs[0].action).toBe('SUPER_ADMIN_BOOTSTRAPPED');
    expect(JSON.stringify(prisma.state.auditLogs[0])).not.toContain('Pilot#Strong2026!');

    // Second execution MUST fail safely without creating another admin
    await expect(
      bootstrapSuperAdmin(prisma, {
        email: 'second@tala.store',
        fullName: 'Second Admin',
        password: 'Pilot#Strong2026!',
      })
    ).rejects.toThrow(/already has an initialized SUPER_ADMIN/i);
    expect(prisma.state.users).toHaveLength(1);
  });
});
