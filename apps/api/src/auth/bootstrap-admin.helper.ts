import { Prisma, PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

export const PASSWORD_POLICY_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,128}$/;

export interface BootstrapAdminInput {
  storeCode?: string;
  email: string;
  fullName: string;
  fullNameAr?: string;
  password: string;
}

export interface BootstrapAdminResult {
  userId: string;
  storeId: string;
  storeCode: string;
  email: string;
  role: 'SUPER_ADMIN';
}

export async function bootstrapSuperAdmin(
  prisma: PrismaClient,
  input: BootstrapAdminInput
): Promise<BootstrapAdminResult> {
  const storeCode = (input.storeCode || 'CAI-01').trim();
  const email = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim();
  const fullNameAr = (input.fullNameAr || fullName).trim();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('A valid administrator email address is required.');
  }
  if (fullName.length < 2) {
    throw new Error('Administrator full name must be at least 2 characters.');
  }
  if (!input.password || !PASSWORD_POLICY_REGEX.test(input.password)) {
    throw new Error(
      'Password does not meet security policy (8-128 chars with uppercase, lowercase, number, and special character).'
    );
  }

  const passwordHash = await argon2.hash(input.password, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });

  return prisma.$transaction(
    async (tx) => {
      const store = await tx.store.findUnique({ where: { code: storeCode } });
      if (!store) {
        throw new Error(`Target store "${storeCode}" not found. Seed database before bootstrapping admin.`);
      }

      const superAdminRole = await tx.role.findUnique({ where: { code: 'SUPER_ADMIN' } });
      if (!superAdminRole) {
        throw new Error('Role SUPER_ADMIN not found. Seed roles/permissions before bootstrapping admin.');
      }

      const existingSuperAdminCount = await tx.user.count({
        where: {
          storeId: store.id,
          roles: { some: { role: { code: 'SUPER_ADMIN' } } },
        },
      });
      if (existingSuperAdminCount > 0) {
        throw new Error(
          `Bootstrap refused: store "${storeCode}" already has an initialized SUPER_ADMIN (one-time bootstrap only).`
        );
      }

      const existingEmail = await tx.user.findUnique({ where: { email } });
      if (existingEmail) {
        throw new Error(`Bootstrap refused: user email "${email}" already exists.`);
      }

      const created = await tx.user.create({
        data: {
          storeId: store.id,
          email,
          passwordHash,
          fullName,
          fullNameAr,
          isActive: true,
          roles: {
            create: [{ roleId: superAdminRole.id }],
          },
        },
      });

      await tx.auditLog.create({
        data: {
          storeId: store.id,
          userId: created.id,
          action: 'SUPER_ADMIN_BOOTSTRAPPED',
          entityType: 'User',
          entityId: created.id,
          afterData: {
            email: created.email,
            fullName: created.fullName,
            fullNameAr: created.fullNameAr,
            role: 'SUPER_ADMIN',
            channel: 'CLI_BOOTSTRAP',
          },
          ipAddress: 'cli-localhost',
        },
      });

      return {
        userId: created.id,
        storeId: store.id,
        storeCode: store.code,
        email: created.email,
        role: 'SUPER_ADMIN' as const,
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );
}

