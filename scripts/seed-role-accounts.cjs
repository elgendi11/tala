const { PrismaClient } = require('@prisma/client');
const argon2 = require('argon2');

const prisma = new PrismaClient();

const ROLE_PERMISSION_MAP = {
  STORE_MANAGER: [
    'dashboard:view',
    'pos:view',
    'pos:create',
    'pos:edit',
    'pos:approve_discount',
    'invoices:view',
    'sales_returns:view',
    'sales_returns:create',
    'sales_returns:approve',
    'products:view',
    'products:create',
    'products:edit',
    'inventory:view',
    'inventory:create',
    'inventory:edit',
    'inventory:manage',
    'customers:view',
    'customers:create',
    'customers:edit',
    'suppliers:view',
    'suppliers:create',
    'suppliers:edit',
    'purchases:view',
    'purchases:create',
    'purchases:edit',
    'purchases:approve',
    'purchases:receive',
    'purchases:return',
    'supplier_payments:view',
    'supplier_payments:create',
    'supplier_statements:view',
    'expenses:view',
    'expenses:create',
    'expenses:submit',
    'expenses:approve',
    'expenses:pay',
    'revenue:view',
    'revenues:view',
    'revenue:create',
    'revenues:create',
    'revenue:approve',
    'cash_shifts:view',
    'cash_shifts:create',
    'cash_shifts:edit',
    'cash_shifts:approve_variance',
    'cash_balances:view',
    'reports:view',
    'reports:export',
    'financial_reports:view',
    'users:view',
  ],
  ACCOUNTANT: [
    'dashboard:view',
    'invoices:view',
    'sales_returns:view',
    'products:view',
    'inventory:view',
    'customers:view',
    'suppliers:view',
    'purchases:view',
    'purchases:export',
    'supplier_payments:view',
    'supplier_payments:create',
    'supplier_payments:manage',
    'supplier_statements:view',
    'supplier_statements:export',
    'expenses:view',
    'expenses:create',
    'expenses:edit',
    'expenses:submit',
    'expenses:approve',
    'expenses:pay',
    'expenses:export',
    'revenue:view',
    'revenues:view',
    'revenue:create',
    'revenues:create',
    'revenue:approve',
    'revenues:approve',
    'revenue:export',
    'revenues:export',
    'cash_balances:view',
    'cash_balances:export',
    'cash_shifts:view',
    'cash_shifts:export',
    'cash_shifts:approve_variance',
    'financial_reports:view',
    'financial_reports:export',
    'reports:view',
    'reports:export',
  ],
  INVENTORY_MANAGER: [
    'dashboard:view',
    'products:view',
    'products:create',
    'products:edit',
    'products:manage',
    'inventory:view',
    'inventory:create',
    'inventory:edit',
    'inventory:manage',
    'inventory:export',
    'suppliers:view',
    'suppliers:create',
    'suppliers:edit',
    'purchases:view',
    'purchases:create',
    'purchases:edit',
    'purchases:receive',
    'purchases:return',
    'reports:view',
  ],
  CASHIER: [
    'dashboard:view',
    'pos:view',
    'pos:create',
    'invoices:view',
    'sales_returns:view',
    'sales_returns:create',
    'products:view',
    'customers:view',
    'customers:create',
    'cash_shifts:view',
    'cash_shifts:create',
    'cash_shifts:edit',
    'cash_balances:view',
  ],
  SALES_EMPLOYEE: [
    'dashboard:view',
    'pos:view',
    'pos:create',
    'invoices:view',
    'products:view',
    'inventory:view',
    'customers:view',
    'customers:create',
    'customers:edit',
  ],
};

const ROLE_USERS = [
  {
    roleCode: 'OWNER',
    email: 'owner@tala.store',
    fullName: 'Boutique Owner',
    fullNameAr: 'مالك البوتيك',
  },
  {
    roleCode: 'STORE_MANAGER',
    email: 'manager@tala.store',
    fullName: 'Branch Manager',
    fullNameAr: 'مدير الفرع',
  },
  {
    roleCode: 'ACCOUNTANT',
    email: 'accountant@tala.store',
    fullName: 'Chief Accountant',
    fullNameAr: 'المحاسب المالي',
  },
  {
    roleCode: 'INVENTORY_MANAGER',
    email: 'inventory@tala.store',
    fullName: 'Vault Manager',
    fullNameAr: 'أمين المخزون',
  },
  {
    roleCode: 'CASHIER',
    email: 'cashier@tala.store',
    fullName: 'Boutique Cashier',
    fullNameAr: 'أمين الصندوق',
  },
  {
    roleCode: 'SALES_EMPLOYEE',
    email: 'sales@tala.store',
    fullName: 'Sales Advisor',
    fullNameAr: 'مستشار المبيعات',
  },
];

async function main() {
  const store = await prisma.store.findFirst({ where: { isActive: true } });
  if (!store) throw new Error('No active store found in database');

  const allPermissions = await prisma.permission.findMany();
  const permByCode = new Map(allPermissions.map((p) => [p.code, p.id]));

  const roles = await prisma.role.findMany();
  const roleByCode = new Map(roles.map((r) => [r.code, r]));

  for (const [roleCode, permCodes] of Object.entries(ROLE_PERMISSION_MAP)) {
    const role = roleByCode.get(roleCode);
    if (!role) continue;

    for (const code of permCodes) {
      const permId = permByCode.get(code);
      if (!permId) continue;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: permId } },
        update: {},
        create: { roleId: role.id, permissionId: permId },
      });
    }
    console.log(`Synced permissions for ${roleCode}: ${permCodes.length}`);
  }

  const defaultPassword = process.env.PILOT_ROLE_PASSWORD || 'Tala@2026!';
  const passwordHash = await argon2.hash(defaultPassword, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });

  for (const ru of ROLE_USERS) {
    const role = roleByCode.get(ru.roleCode);
    if (!role) continue;

    const existingWithRole = await prisma.user.findFirst({
      where: { isActive: true, roles: { some: { roleId: role.id } } },
    });
    if (existingWithRole) {
      console.log(`Role ${ru.roleCode} already has active user: ${existingWithRole.email}`);
      continue;
    }

    const user = await prisma.user.upsert({
      where: { email: ru.email },
      update: { isActive: true, fullName: ru.fullName, fullNameAr: ru.fullNameAr },
      create: {
        storeId: store.id,
        email: ru.email,
        passwordHash,
        fullName: ru.fullName,
        fullNameAr: ru.fullNameAr,
        isActive: true,
      },
    });

    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: role.id } },
      update: {},
      create: { userId: user.id, roleId: role.id },
    });

    console.log(`Provisioned active user for ${ru.roleCode}: ${user.email}`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
