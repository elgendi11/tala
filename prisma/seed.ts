import { PrismaClient, PermissionAction } from '@prisma/client';

const prisma = new PrismaClient();

const MODULES = [
  'dashboard',
  'pos',
  'products',
  'inventory',
  'customers',
  'suppliers',
  'purchases',
  'supplier_payments',
  'supplier_statements',
  'expenses',
  'revenues',
  'revenue',
  'financial_reports',
  'cash_balances',
  'reports',
  'users',
  'settings',
  'cash_shifts',
  'sales_returns',
];

const EXTRA_PERMISSIONS: { module: string; action: PermissionAction; code: string }[] = [
  { module: 'purchases_receiving', action: PermissionAction.manage, code: 'purchases:receive' },
  { module: 'purchases_returns', action: PermissionAction.edit, code: 'purchases:return' },
  { module: 'pos_discounts', action: PermissionAction.approve, code: 'pos:approve_discount' },
  { module: 'cash_shift_variance', action: PermissionAction.approve, code: 'cash_shifts:approve_variance' },
  { module: 'invoices', action: PermissionAction.view, code: 'invoices:view' },
  { module: 'expenses_submit', action: PermissionAction.create, code: 'expenses:submit' },
  { module: 'expenses_pay', action: PermissionAction.manage, code: 'expenses:pay' },
  { module: 'website', action: PermissionAction.view, code: 'website:view' },
  { module: 'website', action: PermissionAction.edit, code: 'website:edit' },
  { module: 'website', action: PermissionAction.approve, code: 'website:publish' },
  { module: 'website_banners', action: PermissionAction.manage, code: 'website:banners' },
  { module: 'website_stories', action: PermissionAction.manage, code: 'website:stories' },
  { module: 'website_categories', action: PermissionAction.manage, code: 'website:categories' },
  { module: 'website_products', action: PermissionAction.manage, code: 'website:products' },
  { module: 'website_collections', action: PermissionAction.manage, code: 'website:collections' },
  { module: 'website_settings', action: PermissionAction.manage, code: 'website:settings' },
];

const ACTIONS: PermissionAction[] = [
  PermissionAction.view,
  PermissionAction.create,
  PermissionAction.edit,
  PermissionAction.approve,
  PermissionAction.cancel,
  PermissionAction.export,
  PermissionAction.manage,
];

const ROLES = [
  { code: 'SUPER_ADMIN', name: 'Super Admin', nameAr: 'مدير النظام العام', isSystem: true },
  { code: 'OWNER', name: 'Owner', nameAr: 'المالك', isSystem: true },
  { code: 'STORE_MANAGER', name: 'Store Manager', nameAr: 'مدير الفرع', isSystem: true },
  { code: 'ACCOUNTANT', name: 'Accountant', nameAr: 'المحاسب', isSystem: true },
  { code: 'INVENTORY_MANAGER', name: 'Inventory Manager', nameAr: 'مدير المخزون', isSystem: true },
  { code: 'CASHIER', name: 'Cashier', nameAr: 'أمين الصندوق', isSystem: true },
  { code: 'SALES_EMPLOYEE', name: 'Sales Employee', nameAr: 'موظف المبيعات', isSystem: true },
];

async function main() {
  // 1. Seed Default Store (Fayoum Flagship, EGP, Arabic, optional tax disabled by default)
  const store = await prisma.store.upsert({
    where: { code: 'CAI-01' },
    update: {},
    create: {
      code: 'CAI-01',
      name: 'TALA Main — Hay Al-Gamea, Fayoum',
      nameAr: 'تلا الرئيسي — حي الجامعة، الفيوم',
      address: 'حي الجامعة، الفيوم',
      phone: '+20 2 2735 0000',
      settings: {
        create: {
          defaultCurrency: 'EGP',
          defaultLanguage: 'ar',
          defaultTaxRate: 0,
          allowNegativeStock: false,
        },
      },
    },
  });

  // 2. Seed Permissions
  const allPermissions: { id: string; code: string }[] = [];
  for (const mod of MODULES) {
    for (const action of ACTIONS) {
      const code = `${mod}:${action}`;
      const perm = await prisma.permission.upsert({
        where: { code },
        update: {},
        create: { module: mod, action, code },
      });
      allPermissions.push(perm);
    }
  }

  for (const ep of EXTRA_PERMISSIONS) {
    const perm = await prisma.permission.upsert({
      where: { code: ep.code },
      update: {},
      create: ep,
    });
    allPermissions.push(perm);
  }

  // 3. Seed Roles
  for (const r of ROLES) {
    const role = await prisma.role.upsert({
      where: { code: r.code },
      update: {},
      create: r,
    });

    if (r.code === 'SUPER_ADMIN' || r.code === 'OWNER') {
      for (const perm of allPermissions) {
        await prisma.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId: perm.id } },
          update: {},
          create: { roleId: role.id, permissionId: perm.id },
        });
      }
    }
  }

  // 4. Seed Payment Methods (Egyptian market: Cash, Cards, InstaPay, E-Wallets; Mada disabled)
  const paymentMethods = [
    { code: 'CASH', name: 'Cash (EGP)', nameAr: 'نقدي (ج.م)', isPhysicalCash: true, isActive: true },
    { code: 'CARD', name: 'Cards', nameAr: 'بطاقات', isPhysicalCash: false, isActive: true },
    { code: 'INSTAPAY', name: 'InstaPay', nameAr: 'إنستاباي', isPhysicalCash: false, isActive: true },
    { code: 'E_WALLET', name: 'E-Wallets', nameAr: 'محافظ إلكترونية', isPhysicalCash: false, isActive: true },
    { code: 'APPLE_PAY', name: 'Apple Pay', nameAr: 'Apple Pay', isPhysicalCash: false, isActive: true },
    { code: 'BANK_TRANSFER', name: 'Bank Transfer', nameAr: 'تحويل بنكي', isPhysicalCash: false, isActive: true },
  ];
  for (const pm of paymentMethods) {
    await prisma.paymentMethod.upsert({
      where: { code: pm.code },
      update: { name: pm.name, nameAr: pm.nameAr, isPhysicalCash: pm.isPhysicalCash, isActive: pm.isActive },
      create: pm,
    });
  }
  await prisma.paymentMethod.updateMany({
    where: { code: 'MADA' },
    data: { isActive: false },
  });

  // 5. Seed Default Cash Register
  const existingReg = await prisma.cashRegister.findFirst({ where: { storeId: store.id } });
  if (!existingReg) {
    await prisma.cashRegister.create({
      data: {
        storeId: store.id,
        name: 'Main Boutique Register #1',
        nameAr: 'صندوق البوتيك الرئيسي ١',
      },
    });
  }

  // 6. Seed Luxury Accessory Categories (EN + AR)
  const categories = [
    { code: 'WATCHES', name: 'Watches', nameAr: 'ساعات' },
    { code: 'RINGS', name: 'Rings', nameAr: 'خواتم' },
    { code: 'NECKLACES', name: 'Necklaces', nameAr: 'عقود' },
    { code: 'BRACELETS', name: 'Bracelets', nameAr: 'أساور' },
    { code: 'EARRINGS', name: 'Earrings', nameAr: 'أقراط' },
    { code: 'BAGS', name: 'Bags', nameAr: 'حقائب' },
    { code: 'WALLETS', name: 'Wallets', nameAr: 'محافظ' },
    { code: 'SUNGLASSES', name: 'Sunglasses', nameAr: 'نظارات شمسية' },
    { code: 'HAIR_ACCESSORIES', name: 'Hair Accessories', nameAr: 'إكسسوارات الشعر' },
    { code: 'BELTS', name: 'Belts', nameAr: 'أحزمة' },
    { code: 'MENS_ACCESSORIES', name: "Men's Accessories", nameAr: 'إكسسوارات رجالية' },
  ];
  for (const cat of categories) {
    await prisma.category.upsert({
      where: { code: cat.code },
      update: { name: cat.name, nameAr: cat.nameAr },
      create: cat,
    });
  }

  // 7. Seed Default Discount Rule (Max 10% without supervisor approval)
  const existingRule = await prisma.discountRule.findFirst();
  if (!existingRule) {
    await prisma.discountRule.create({
      data: {
        name: 'Standard Cashier Discount Limit',
        maxPercentWithoutApproval: 10.0,
        isActive: true,
      },
    });
  }

  // 8. Seed Default Expense & Revenue Categories
  const expenseCats = [
    { name: 'Boutique Lease', nameAr: 'إيجار البوتيك' },
    { name: 'Luxury Packaging', nameAr: 'التغليف الفاخر' },
    { name: 'Private Client Events', nameAr: 'فعاليات كبار الشخصيات' },
    { name: 'Payroll & Concierge', nameAr: 'الرواتب والضيافة' },
    { name: 'Utilities & Maintenance', nameAr: 'المرافق والصيانة' },
  ];
  for (const ec of expenseCats) {
    await prisma.expenseCategory.upsert({
      where: { name: ec.name },
      update: { nameAr: ec.nameAr },
      create: ec,
    });
  }

  const revenueCats = [
    { name: 'Private Styling Fee', nameAr: 'رسوم تنسيق خاص' },
    { name: 'Watch Repair & Service', nameAr: 'صيانة وإصلاح الساعات' },
    { name: 'Gift Wrapping & Engraving', nameAr: 'تغليف فاخر ونقش' },
  ];
  for (const rc of revenueCats) {
    await prisma.revenueCategory.upsert({
      where: { name: rc.name },
      update: { nameAr: rc.nameAr },
      create: rc,
    });
  }

  console.log('Seed completed for store:', store.code);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

