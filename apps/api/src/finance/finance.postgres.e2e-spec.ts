import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { AppModule } from '../app.module';

/**
 * REAL POSTGRESQL 16 INTEGRATION & FINANCIAL RECONCILIATION SUITE (Phase G)
 * Executes all 12 required scenarios against PostgreSQL via DATABASE_URL.
 * Uses isolated test stores (Store A & Store B) and cleans up ONLY its own records in afterAll.
 */
describe('Phase G: Expenses, Revenue & Financial Management (Real PostgreSQL Suite)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;

  const ts = Date.now();
  let storeAId: string;
  let storeBId: string;
  let restrictedRoleId: string;

  let adminUserId: string;
  let clerkUserId: string;
  let storeBUserId: string;

  let adminToken: string;
  let clerkToken: string;
  let storeBToken: string;

  let parentExpCatId: string;
  let subExpCatId: string;
  let revCatId: string;
  let shiftAId: string;
  let shiftBId: string;

  let productBId: string;
  let variantBId: string;
  let supplierBId: string | undefined;

  let mainExpenseId: string;
  let manualRevPendingId: string;
  let cashManualRevId: string;

  beforeAll(async () => {
    prisma = new PrismaClient();
    await prisma.$connect();

    const superAdminRole = await prisma.role.findUniqueOrThrow({ where: { code: 'SUPER_ADMIN' } });

    // Create dedicated restricted clerk role lacking approve/pay permissions
    const clerkPermCodes = [
      'expenses:view',
      'expenses:create',
      'expenses:edit',
      'expenses:submit',
      'revenue:view',
      'revenue:create',
    ];
    const clerkPerms = await prisma.permission.findMany({
      where: { code: { in: clerkPermCodes } },
    });
    const restrictedRole = await prisma.role.create({
      data: {
        code: `G_CLERK_${ts}`,
        name: 'Phase G Finance Clerk',
        nameAr: 'موظف مالي اختباري',
        permissions: {
          create: clerkPerms.map((p) => ({ permissionId: p.id })),
        },
      },
    });
    restrictedRoleId = restrictedRole.id;

    const storeA = await prisma.store.create({
      data: {
        code: `PG-G-A-${ts}`,
        name: 'Phase G Store A',
        nameAr: 'متجر ج أ',
        settings: {
          create: {
            defaultCurrency: 'EGP',
            defaultLanguage: 'ar',
            defaultTaxRate: 0.14,
            allowNegativeStock: false,
          },
        },
        cashRegisters: { create: [{ name: 'G Register A', nameAr: 'صندوق ج أ' }] },
      },
    });
    storeAId = storeA.id;

    const storeB = await prisma.store.create({
      data: {
        code: `PG-G-B-${ts}`,
        name: 'Phase G Store B',
        nameAr: 'متجر ج ب',
        settings: {
          create: {
            defaultCurrency: 'EGP',
            defaultLanguage: 'ar',
            defaultTaxRate: 0.14,
            allowNegativeStock: false,
          },
        },
        cashRegisters: { create: [{ name: 'G Register B', nameAr: 'صندوق ج ب' }] },
      },
    });
    storeBId = storeB.id;

    const pwHash = await argon2.hash('PhaseGTest@2026!', { type: argon2.argon2id });

    const admin = await prisma.user.create({
      data: {
        storeId: storeAId,
        email: `g-admin-${ts}@tala.luxury`,
        passwordHash: pwHash,
        fullName: 'G Store A Admin',
        fullNameAr: 'مدير أ',
        roles: { create: [{ roleId: superAdminRole.id }] },
      },
    });
    adminUserId = admin.id;

    const clerk = await prisma.user.create({
      data: {
        storeId: storeAId,
        email: `g-clerk-${ts}@tala.luxury`,
        passwordHash: pwHash,
        fullName: 'G Finance Clerk',
        fullNameAr: 'موظف',
        roles: { create: [{ roleId: restrictedRoleId }] },
      },
    });
    clerkUserId = clerk.id;

    const sbAdmin = await prisma.user.create({
      data: {
        storeId: storeBId,
        email: `g-storeb-${ts}@tala.luxury`,
        passwordHash: pwHash,
        fullName: 'G Store B Admin',
        fullNameAr: 'مدير ب',
        roles: { create: [{ roleId: superAdminRole.id }] },
      },
    });
    storeBUserId = sbAdmin.id;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    const login = async (email: string) => {
      const r = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: 'PhaseGTest@2026!' })
        .expect(200);
      return r.body.accessToken as string;
    };

    adminToken = await login(admin.email);
    clerkToken = await login(clerk.email);
    storeBToken = await login(sbAdmin.email);

    // Create parent + child expense category and revenue category for isolated run
    const pCatRes = await request(app.getHttpServer())
      .post('/api/v1/expense-categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `G Marketing ${ts}`, nameAr: `تسويق ${ts}` })
      .expect(201);
    parentExpCatId = pCatRes.body.id;

    const sCatRes = await request(app.getHttpServer())
      .post('/api/v1/expense-categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `G Digital Ads ${ts}`, nameAr: `إعلانات ${ts}`, parentId: parentExpCatId })
      .expect(201);
    subExpCatId = sCatRes.body.id;

    const rCatRes = await request(app.getHttpServer())
      .post('/api/v1/revenue-categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `G Concierge Fee ${ts}`, nameAr: `رسوم ضيافة ${ts}` })
      .expect(201);
    revCatId = rCatRes.body.id;
  });

  afterAll(async () => {
    if (app) await app.close();
    if (prisma) {
      const stores = [storeAId, storeBId];
      await prisma.auditLog.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.financialMovement.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.expensePayment.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.expense.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.recurringExpense.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.revenueEntry.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.salesReturn.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.salesInvoice.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.cashShift.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.cashRegister.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.supplierPayment.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.purchaseInvoice.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.inventoryMovement.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.inventoryBalance.deleteMany({ where: { storeId: { in: stores } } });
      if (productBId) {
        await prisma.product.deleteMany({ where: { id: productBId } });
      }
      if (supplierBId) {
        await prisma.supplier.deleteMany({ where: { id: supplierBId } });
      }
      await prisma.expenseCategory.deleteMany({ where: { id: subExpCatId } });
      await prisma.expenseCategory.deleteMany({ where: { id: parentExpCatId } });
      await prisma.revenueCategory.deleteMany({ where: { id: revCatId } });
      await prisma.user.deleteMany({
        where: { id: { in: [adminUserId, clerkUserId, storeBUserId] } },
      });
      await prisma.role.deleteMany({ where: { id: restrictedRoleId } });
      await prisma.store.deleteMany({ where: { id: { in: stores } } });
      await prisma.$disconnect();
    }
  });

  it('1. Expense approval lifecycle: draft -> edit -> submit -> lock edit -> approve -> audit log', async () => {
    const draft = await request(app.getHttpServer())
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${clerkToken}`)
      .send({
        categoryId: subExpCatId,
        vendor: 'Cairo Billboard Co',
        amount: 900,
        referenceNumber: `EXP-G1-${ts}`,
        notes: 'Q4 luxury campaign',
      })
      .expect(201);
    mainExpenseId = draft.body.id;
    expect(draft.body.status).toBe('DRAFT');

    // Edit while DRAFT
    const edited = await request(app.getHttpServer())
      .patch(`/api/v1/expenses/${mainExpenseId}`)
      .set('Authorization', `Bearer ${clerkToken}`)
      .send({ amount: 1000 })
      .expect(200);
    expect(Number(edited.body.amount)).toBe(1000);

    // Submit for approval
    const submitted = await request(app.getHttpServer())
      .post(`/api/v1/expenses/${mainExpenseId}/submit`)
      .set('Authorization', `Bearer ${clerkToken}`)
      .expect(200);
    expect(submitted.body.status).toBe('PENDING_APPROVAL');

    // Editing after submission must fail
    await request(app.getHttpServer())
      .patch(`/api/v1/expenses/${mainExpenseId}`)
      .set('Authorization', `Bearer ${clerkToken}`)
      .send({ amount: 500 })
      .expect(400);

    // Approve by authorized admin
    const approved = await request(app.getHttpServer())
      .post(`/api/v1/expenses/${mainExpenseId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(approved.body.status).toBe('APPROVED');

    // Verify audit trail in PostgreSQL
    const logs = await prisma.auditLog.findMany({
      where: { storeId: storeAId, entityId: mainExpenseId },
    });
    const actions = logs.map((l) => l.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'EXPENSE_CREATED',
        'EXPENSE_UPDATED',
        'EXPENSE_SUBMITTED',
        'EXPENSE_APPROVED',
      ])
    );
  });

  it('2. Unauthorized expense approval, pay & reverse are denied (403)', async () => {
    const exp = await request(app.getHttpServer())
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${clerkToken}`)
      .send({
        categoryId: parentExpCatId,
        vendor: 'Unauthorized Check Vendor',
        amount: 250,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${exp.body.id}/approve`)
      .set('Authorization', `Bearer ${clerkToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${exp.body.id}/pay`)
      .set('Authorization', `Bearer ${clerkToken}`)
      .send({ amount: 250, paymentMethodCode: 'BANK_TRANSFER', channel: 'BANK', idempotencyKey: `unauth-${ts}` })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${exp.body.id}/reverse`)
      .set('Authorization', `Bearer ${clerkToken}`)
      .send({ reason: 'Unauthorized reversal' })
      .expect(403);
  });

  it('3. Partial expense payment & overpayment protection on real PostgreSQL', async () => {
    // Open cash shift A with 1,000 EGP opening float for cash payment + separation tests
    const shiftRes = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts/open')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ openingCash: 1000 })
      .expect(201);
    shiftAId = shiftRes.body.id;

    // Pay 400 EGP CASH out of 1,000 EGP -> PARTIALLY_PAID
    const pay1 = await request(app.getHttpServer())
      .post(`/api/v1/expenses/${mainExpenseId}/pay`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        amount: 400,
        paymentMethodCode: 'CASH',
        channel: 'CASH',
        cashShiftId: shiftAId,
        idempotencyKey: `pg-g3-part1-${ts}`,
      })
      .expect(201);
    expect(pay1.body.expense.status).toBe('PARTIALLY_PAID');
    expect(Number(pay1.body.expense.paidAmount)).toBe(400);

    // Attempt paying 700 EGP (exceeds remaining 600 EGP) -> 400
    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${mainExpenseId}/pay`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        amount: 700,
        paymentMethodCode: 'BANK_TRANSFER',
        channel: 'BANK',
        idempotencyKey: `pg-g3-over-${ts}`,
      })
      .expect(400);

    // Pay remaining 600 EGP via BANK -> PAID
    const pay2 = await request(app.getHttpServer())
      .post(`/api/v1/expenses/${mainExpenseId}/pay`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        amount: 600,
        paymentMethodCode: 'BANK_TRANSFER',
        channel: 'BANK',
        idempotencyKey: `pg-g3-part2-${ts}`,
      })
      .expect(201);
    expect(pay2.body.expense.status).toBe('PAID');
    expect(Number(pay2.body.expense.paidAmount)).toBe(1000);
  });

  it('4. Duplicate expense payment prevention (idempotencyKey -> 409 Conflict)', async () => {
    const exp = await request(app.getHttpServer())
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ categoryId: parentExpCatId, vendor: 'Idempotency Vendor', amount: 300 })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${exp.body.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const idemKey = `pg-g4-dup-${ts}`;
    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${exp.body.id}/pay`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: 150, paymentMethodCode: 'BANK_TRANSFER', channel: 'BANK', idempotencyKey: idemKey })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${exp.body.id}/pay`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: 150, paymentMethodCode: 'BANK_TRANSFER', channel: 'BANK', idempotencyKey: idemKey })
      .expect(409);

    const dbExp = await prisma.expense.findUniqueOrThrow({
      where: { id: exp.body.id },
      include: { payments: true },
    });
    expect(dbExp.payments.length).toBe(1);
    expect(Number(dbExp.paidAmount)).toBe(150);
  });

  it('5. Expense cancellation (draft) & controlled reversal (paid -> net 0 OpEx & reversed treasury)', async () => {
    // Draft expense cancellation
    const draftExp = await request(app.getHttpServer())
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ categoryId: parentExpCatId, vendor: 'Draft To Cancel', amount: 500 })
      .expect(201);

    const cancelled = await request(app.getHttpServer())
      .post(`/api/v1/expenses/${draftExp.body.id}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(cancelled.body.status).toBe('CANCELLED');

    // Paid expense cannot be directly cancelled -> 400
    const revTarget = await request(app.getHttpServer())
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ categoryId: parentExpCatId, vendor: 'To Reverse', amount: 200 })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${revTarget.body.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${revTarget.body.id}/pay`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        amount: 200,
        paymentMethodCode: 'CASH',
        channel: 'CASH',
        cashShiftId: shiftAId,
        idempotencyKey: `pg-g5-pay-${ts}`,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${revTarget.body.id}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);

    const summaryBefore = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/summary')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // Reverse paid cash expense -> restores physical cash +200 and nets operatingExpenses down by 200
    const reversal = await request(app.getHttpServer())
      .post(`/api/v1/expenses/${revTarget.body.id}/reverse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Wrong vendor billed' })
      .expect(201);
    expect(Number(reversal.body.amount)).toBe(-200);

    // Second reversal blocked -> 400/409
    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${revTarget.body.id}/reverse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Duplicate' })
      .expect(400);

    const summaryAfter = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/summary')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(summaryAfter.body.metrics.operatingExpenses).toBe(
      summaryBefore.body.metrics.operatingExpenses - 200
    );
    expect(summaryAfter.body.metrics.physicalCashBalance).toBe(
      summaryBefore.body.metrics.physicalCashBalance + 200
    );
  });

  it('6. Manual revenue posting (pending -> approve & cash collection -> reverse)', async () => {
    const pendingRev = await request(app.getHttpServer())
      .post('/api/v1/revenues')
      .set('Authorization', `Bearer ${clerkToken}`)
      .send({
        revenueCategoryId: revCatId,
        payerName: 'VIP Salon Guest',
        netAmount: 400,
        taxAmount: 0,
        channel: 'BANK',
        paymentMethodCode: 'BANK_TRANSFER',
        requiresApproval: true,
        notes: 'Awaiting CFO review',
      })
      .expect(201);
    manualRevPendingId = pendingRev.body.id;
    expect(pendingRev.body.status).toBe('PENDING_APPROVAL');

    // Clerk cannot approve -> 403
    await request(app.getHttpServer())
      .post(`/api/v1/revenues/${manualRevPendingId}/approve`)
      .set('Authorization', `Bearer ${clerkToken}`)
      .expect(403);

    const balBeforeApprove = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/cash-balances')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // Approve pending revenue -> posts BANK FinancialMovement
    const approved = await request(app.getHttpServer())
      .post(`/api/v1/revenues/${manualRevPendingId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(approved.body.status).toBe('APPROVED');

    const balAfterApprove = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/cash-balances')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(balAfterApprove.body.bankBalance).toBe(balBeforeApprove.body.bankBalance + 400);

    // Immediate CASH manual revenue posts directly into open shift CashMovements
    const cashRev = await request(app.getHttpServer())
      .post('/api/v1/revenues')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        revenueCategoryId: revCatId,
        payerName: 'Walk-in Engraving',
        netAmount: 150,
        taxAmount: 0,
        channel: 'CASH',
        paymentMethodCode: 'CASH',
        cashShiftId: shiftAId,
      })
      .expect(201);
    cashManualRevId = cashRev.body.id;

    const balAfterCashRev = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/cash-balances')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(balAfterCashRev.body.physicalCashBalance).toBe(
      balAfterApprove.body.physicalCashBalance + 150
    );
  });

  it('7. POS revenue duplication prevention (blocks SALES_INVOICE/SALES_RETURN & duplicate sourceId)', async () => {
    for (const blockedType of ['SALES_INVOICE', 'SALES_RETURN', 'MANUAL_REVENUE_REVERSAL']) {
      await request(app.getHttpServer())
        .post('/api/v1/revenues')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          revenueCategoryId: revCatId,
          sourceType: blockedType,
          netAmount: 100,
          channel: 'BANK',
          paymentMethodCode: 'BANK_TRANSFER',
        })
        .expect(400);
    }

    const fixedSourceId = '00000000-0000-4000-8000-000000000777';
    await request(app.getHttpServer())
      .post('/api/v1/revenues')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        revenueCategoryId: revCatId,
        sourceType: 'SERVICE_CONTRACT',
        sourceId: fixedSourceId,
        netAmount: 250,
        channel: 'BANK',
        paymentMethodCode: 'BANK_TRANSFER',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/revenues')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        revenueCategoryId: revCatId,
        sourceType: 'SERVICE_CONTRACT',
        sourceId: fixedSourceId,
        netAmount: 250,
        channel: 'BANK',
        paymentMethodCode: 'BANK_TRANSFER',
      })
      .expect(409);
  });

  it('8. Cash vs. Bank separation preserves independent physical cash drawer and bank ledgers', async () => {
    const before = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/cash-balances')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // Expected in Store A up to this step:
    // Cash: 1000 float - 400 (mainExpense cash) - 200 (revTarget) + 200 (reversal) + 150 (cashRev) = 750 EGP
    // Bank: -600 (mainExpense bank) - 150 (test #4 bank) + 400 (pendingRev approved) + 250 (service contract) = -100 EGP
    expect(before.body.physicalCashBalance).toBe(750);
    expect(before.body.bankBalance).toBe(-100);

    // Reverse cash manual revenue -> restores only physical cash (-150), bankBalance unchanged
    await request(app.getHttpServer())
      .post(`/api/v1/revenues/${cashManualRevId}/reverse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Client refund' })
      .expect(201);

    const after = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/cash-balances')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(after.body.physicalCashBalance).toBe(600);
    expect(after.body.bankBalance).toBe(-100);
  });

  it('9. Recurring expense schedule generates due PENDING_APPROVAL expenses once and advances nextRunDate', async () => {
    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    const rec = await request(app.getHttpServer())
      .post('/api/v1/recurring-expenses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        categoryId: parentExpCatId,
        vendor: 'Zamalek Security Monthly',
        amount: 650,
        frequency: 'MONTHLY',
        nextRunDate: yesterday,
        notes: 'Monthly security retainer',
      })
      .expect(201);

    const gen1 = await request(app.getHttpServer())
      .post('/api/v1/recurring-expenses/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);
    expect(gen1.body.generatedCount).toBe(1);
    expect(gen1.body.items[0].status).toBe('PENDING_APPROVAL');
    expect(Number(gen1.body.items[0].amount)).toBe(650);

    const updatedRec = await prisma.recurringExpense.findUniqueOrThrow({ where: { id: rec.body.id } });
    expect(updatedRec.nextRunDate.getTime()).toBeGreaterThan(Date.now());

    // Idempotent check: immediate re-run generates 0 expenses
    const gen2 = await request(app.getHttpServer())
      .post('/api/v1/recurring-expenses/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);
    expect(gen2.body.generatedCount).toBe(0);
  });

  it('10. Concurrent expense payments against the same approved expense prevent double-payment via FOR UPDATE', async () => {
    const exp = await request(app.getHttpServer())
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ categoryId: parentExpCatId, vendor: 'Concurrency Vendor', amount: 500 })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${exp.body.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const [r1, r2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/expenses/${exp.body.id}/pay`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          amount: 500,
          paymentMethodCode: 'BANK_TRANSFER',
          channel: 'BANK',
          idempotencyKey: `conc-1-${ts}`,
        }),
      request(app.getHttpServer())
        .post(`/api/v1/expenses/${exp.body.id}/pay`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          amount: 500,
          paymentMethodCode: 'BANK_TRANSFER',
          channel: 'BANK',
          idempotencyKey: `conc-2-${ts}`,
        }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 400]);

    const finalExp = await prisma.expense.findUniqueOrThrow({
      where: { id: exp.body.id },
      include: { payments: true },
    });
    expect(Number(finalExp.paidAmount)).toBe(500);
    expect(finalExp.status).toBe('PAID');
    expect(finalExp.payments.length).toBe(1);
  });

  it('11. Cross-store isolation blocks Store B from Store A expenses and revenues', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${mainExpenseId}/approve`)
      .set('Authorization', `Bearer ${storeBToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${mainExpenseId}/reverse`)
      .set('Authorization', `Bearer ${storeBToken}`)
      .send({ reason: 'Cross store attempt' })
      .expect(404);

    await request(app.getHttpServer())
      .post(`/api/v1/revenues/${manualRevPendingId}/reverse`)
      .set('Authorization', `Bearer ${storeBToken}`)
      .send({ reason: 'Cross store attempt' })
      .expect(404);

    const storeBSummary = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/summary')
      .set('Authorization', `Bearer ${storeBToken}`)
      .expect(200);
    expect(storeBSummary.body.metrics.netSales).toBe(0);
    expect(storeBSummary.body.metrics.operatingExpenses).toBe(0);
    expect(storeBSummary.body.metrics.otherOperatingRevenue).toBe(0);
  });

  it('12. Full End-to-End Financial Report Reconciliation (POS + Return + Manual Rev + OpEx + Supplier Pay + CSV Export)', async () => {
    const cat = await prisma.category.findFirstOrThrow();
    const baseSummary = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/summary')
      .set('Authorization', `Bearer ${storeBToken}`)
      .expect(200);
    const baseLiabilities = baseSummary.body.metrics.outstandingSupplierLiabilities;

    // 1. Create Store B product (cost 40, price 100, tax-exempt for clean arithmetic) + 10 opening stock @ 40
    const prod = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${storeBToken}`)
      .send({
        name: `Boutique Scarf ${ts}`,
        nameAr: `وشاح حرير ${ts}`,
        sku: `PG-G12-${ts}`,
        barcode: `622888${ts}`,
        categoryId: cat.id,
        purchaseCost: 40,
        sellingPrice: 100,
        minSellingPrice: 80,
        isTaxable: false,
        taxRate: 0,
      })
      .expect(201);
    productBId = prod.body.id;
    variantBId = prod.body.variants[0].id;

    await request(app.getHttpServer())
      .post('/api/v1/inventory/opening-stock')
      .set('Authorization', `Bearer ${storeBToken}`)
      .send({ variantId: variantBId, quantity: 10, unitCost: 40 })
      .expect(201);

    // 2. Open Store B Cash Shift (1,000 EGP)
    const shiftRes = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts/open')
      .set('Authorization', `Bearer ${storeBToken}`)
      .send({ openingCash: 1000 })
      .expect(201);
    shiftBId = shiftRes.body.id;

    // 3. POS Sales: 3 CASH (300 EGP) + 2 CARD (200 EGP) => Gross Sales = 500, COGS = 5*40 = 200
    const cashInv = await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${storeBToken}`)
      .send({
        idempotencyKey: `g12-cash-${ts}`,
        cashShiftId: shiftBId,
        items: [{ variantId: variantBId, quantity: 3 }],
        payments: [{ paymentMethodCode: 'CASH', amount: 300 }],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${storeBToken}`)
      .send({
        idempotencyKey: `g12-card-${ts}`,
        cashShiftId: shiftBId,
        items: [{ variantId: variantBId, quantity: 2 }],
        payments: [{ paymentMethodCode: 'CARD', amount: 200, reference: 'VISA-9001' }],
      })
      .expect(201);

    // 4. Sales Return: 1 RESELLABLE unit CASH (100 EGP refund, COGS restored 40)
    await request(app.getHttpServer())
      .post('/api/v1/sales-returns')
      .set('Authorization', `Bearer ${storeBToken}`)
      .send({
        salesInvoiceId: cashInv.body.id,
        idempotencyKey: `g12-ret-${ts}`,
        cashShiftId: shiftBId,
        refundMethodCode: 'CASH',
        reason: 'Wrong color',
        items: [
          {
            salesInvoiceItemId: cashInv.body.items[0].id,
            quantity: 1,
            disposition: 'RESELLABLE',
          },
        ],
      })
      .expect(201);

    // Net Sales = 400, COGS = 160 -> Gross Profit = 240

    // 5. Other Operating Revenue (BANK +150 EGP)
    await request(app.getHttpServer())
      .post('/api/v1/revenues')
      .set('Authorization', `Bearer ${storeBToken}`)
      .send({
        revenueCategoryId: revCatId,
        payerName: 'Custom Gift Service',
        netAmount: 150,
        taxAmount: 0,
        channel: 'BANK',
        paymentMethodCode: 'BANK_TRANSFER',
      })
      .expect(201);

    // 6. Operating Expense (100 EGP, Approved & Paid via BANK)
    const expB = await request(app.getHttpServer())
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${storeBToken}`)
      .send({ categoryId: parentExpCatId, vendor: 'Atelier Electric', amount: 100 })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${expB.body.id}/approve`)
      .set('Authorization', `Bearer ${storeBToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${expB.body.id}/pay`)
      .set('Authorization', `Bearer ${storeBToken}`)
      .send({
        amount: 100,
        paymentMethodCode: 'BANK_TRANSFER',
        channel: 'BANK',
        idempotencyKey: `g12-exp-${ts}`,
      })
      .expect(201);

    // 7. Supplier Liability & Payment (500 EGP Invoice, 200 EGP BANK Payment -> 300 Payable)
    // Must NEVER be counted inside Operating Expenses!
    const sup = await request(app.getHttpServer())
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${storeBToken}`)
      .send({ name: `PG Finance Supplier ${ts}`, nameAr: `مورد اختباري ${ts}` })
      .expect(201);
    supplierBId = sup.body.id;

    const pInv = await request(app.getHttpServer())
      .post('/api/v1/purchase-invoices')
      .set('Authorization', `Bearer ${storeBToken}`)
      .send({
        supplierId: supplierBId,
        invoiceNumber: `PINV-G12-${ts}`,
        subtotal: 500,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/supplier-payments')
      .set('Authorization', `Bearer ${storeBToken}`)
      .send({
        supplierId: supplierBId,
        purchaseInvoiceId: pInv.body.id,
        amount: 200,
        method: 'BANK_TRANSFER',
        idempotencyKey: `g12-spay-${ts}`,
      })
      .expect(201);

    // 8. Reconcile Financial Summary
    const summary = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/summary')
      .set('Authorization', `Bearer ${storeBToken}`)
      .expect(200);

    const m = summary.body.metrics;
    expect(summary.body.currency).toBe('EGP');
    expect(m.grossSales).toBe(500);
    expect(m.salesReturns).toBe(100);
    expect(m.netSales).toBe(400);
    expect(m.cogs).toBe(160);
    expect(m.grossProfit).toBe(240); // 400 - 160
    expect(m.otherOperatingRevenue).toBe(150);
    expect(m.operatingExpenses).toBe(100); // Supplier payment (200) NOT included!
    expect(m.operatingResult).toBe(290); // 240 + 150 - 100
    expect(m.physicalCashBalance).toBe(1200); // 1000 open + 300 cash sale - 100 cash refund
    expect(m.bankBalance).toBe(50); // 200 card sale + 150 manual bank rev - 100 bank exp - 200 bank supplier payment
    expect(m.outstandingSupplierLiabilities).toBe(baseLiabilities + 300);

    // 9. Verify CSV export reconciles identically
    const csvRes = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/export')
      .set('Authorization', `Bearer ${storeBToken}`)
      .expect(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('Gross Profit,240.00');
    expect(csvRes.text).toContain('Operating Result,290.00');
  });
});
