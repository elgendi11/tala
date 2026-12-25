import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { BiSalesProfitService } from '../reports/bi-sales-profit.service';
import { BiInventoryPurchasingService } from '../reports/bi-inventory-purchasing.service';
import { BiFinancialService } from '../reports/bi-financial.service';
import { buildKpiComparison, resolveDashboardWindows } from './dto/dashboard.dto';

describe('Phase I: Executive Dashboard & Control Center (Unit, RBAC & UI Contract Suite)', () => {
  describe('Period Window & KPI Comparison Helpers', () => {
    it('computes previous_period and previous_week windows accurately with single-day trend expansion', () => {
      const now = new Date('2026-11-25T15:00:00.000Z');
      const daily = resolveDashboardWindows({ compareMode: 'previous_period', trendGranularity: 'daily' }, now);
      expect(daily.fromIso).toBe('2026-11-25T00:00:00.000Z');
      expect(daily.toIso).toBe('2026-11-25T23:59:59.999Z');
      expect(daily.prevFromIso).toBe('2026-11-24T00:00:00.000Z');
      expect(daily.prevToIso).toBe('2026-11-24T23:59:59.999Z');
      expect(daily.spanDays).toBe(1);
      expect(daily.trendFromIso).toBe('2026-11-12T00:00:00.000Z'); // 14-day inclusive lookback

      const prevWeek = resolveDashboardWindows(
        { from: '2026-11-25', to: '2026-11-25', compareMode: 'previous_week' },
        now
      );
      expect(prevWeek.prevFromIso).toBe('2026-11-18T00:00:00.000Z');
      expect(prevWeek.prevToIso).toBe('2026-11-18T23:59:59.999Z');

      const noCmp = resolveDashboardWindows({ from: '2026-11-20', to: '2026-11-25', compareMode: 'none' }, now);
      expect(noCmp.prevFromIso).toBeNull();
      expect(noCmp.prevToIso).toBeNull();
      expect(noCmp.trendFromIso).toBe('2026-11-20T00:00:00.000Z');
    });

    it('calculates KPI deltas safely including zero and negative baselines', () => {
      expect(buildKpiComparison(1500, 1000)).toEqual({
        value: 1500,
        previous: 1000,
        delta: 500,
        deltaPct: 50,
      });

      expect(buildKpiComparison(300, 0)).toEqual({
        value: 300,
        previous: 0,
        delta: 300,
        deltaPct: null,
      });

      expect(buildKpiComparison(100, -200)).toEqual({
        value: 100,
        previous: -200,
        delta: 300,
        deltaPct: 150,
      });
    });
  });

  describe('Responsive Layout & Error/Empty State UI Contracts', () => {
    it('verifies DashboardModule & ui.css implement responsive grids, error retry, loading, empty states, and RTL/EGP support', () => {
      const uiCss = fs.readFileSync(
        path.resolve(__dirname, '../../../web/src/components/ui/ui.css'),
        'utf8'
      );
      expect(uiCss).toContain('.exec-kpi-grid');
      expect(uiCss).toContain('.split-panel-grid');
      expect(uiCss).toContain('@media (max-width: 1280px)');
      expect(uiCss).toContain('@media (max-width: 640px)');

      const dashTsx = fs.readFileSync(
        path.resolve(__dirname, '../../../web/src/modules/DashboardModule.tsx'),
        'utf8'
      );
      expect(dashTsx).toContain('/v1/dashboard/control-center');
      expect(dashTsx).toContain('TableSkeleton');
      expect(dashTsx).toContain('EmptyState');
      expect(dashTsx).toContain('apiError');
      expect(dashTsx).toContain('compareMode');
      expect(dashTsx).toContain('ActionCenterPanel');
      expect(dashTsx).toContain('Physical Cash');
      expect(dashTsx).toContain('Bank & Card');
    });
  });

  describe('Controller RBAC, Cross-Store Guard & Role-Based Visibility (Mock Suite)', () => {
    let app: INestApplication;
    let adminToken: string;
    let cashierToken: string;
    let deniedToken: string;
    const storeA = '11111111-1111-4111-8111-111111111111';
    const storeB = '22222222-2222-4222-8222-222222222222';

    beforeAll(async () => {
      const pwHash = await argon2.hash('PhaseI@2026!', { type: argon2.argon2id });
      const users = [
        {
          id: 'u-admin',
          storeId: storeA,
          email: 'i-admin@tala.test',
          passwordHash: pwHash,
          fullName: 'Executive Admin',
          fullNameAr: 'المدير التنفيذي',
          isActive: true,
          roles: [{ role: { code: 'SUPER_ADMIN', permissions: [] } }],
        },
        {
          id: 'u-cashier',
          storeId: storeA,
          email: 'i-cashier@tala.test',
          passwordHash: pwHash,
          fullName: 'Boutique Cashier',
          fullNameAr: 'كاشير البوتيك',
          isActive: true,
          roles: [
            {
              role: {
                code: 'CASHIER',
                permissions: [
                  { permission: { code: 'dashboard:view' } },
                  { permission: { code: 'pos:view' } },
                  { permission: { code: 'cash_shifts:view' } },
                  { permission: { code: 'inventory:view' } },
                ],
              },
            },
          ],
        },
        {
          id: 'u-none',
          storeId: storeA,
          email: 'i-none@tala.test',
          passwordHash: pwHash,
          fullName: 'No Dashboard',
          fullNameAr: 'بدون لوحة',
          isActive: true,
          roles: [{ role: { code: 'LIMITED', permissions: [{ permission: { code: 'products:view' } }] } }],
        },
      ];

      const mockPrisma: any = {
        user: {
          findUnique: async ({ where }: any) =>
            users.find((u) => (where.id ? u.id === where.id : u.email === where.email)) ?? null,
          update: async ({ where, data }: any) => ({ ...users.find((u) => u.id === where.id), ...data }),
        },
        refreshToken: { create: async ({ data }: any) => data },
        store: {
          findUnique: async () => ({
            id: storeA,
            code: 'CAI-01',
            name: 'TALA Flagship',
            nameAr: 'تلا الرئيسي',
            settings: { defaultCurrency: 'EGP', defaultLanguage: 'ar' },
          }),
        },
        salesInvoice: { findMany: async () => [] },
        purchaseOrder: { count: async () => 2 },
        expense: { aggregate: async () => ({ _count: { id: 3 }, _sum: { amount: 1500 } }) },
        cashShift: { findMany: async () => [] },
        purchaseInvoice: { findMany: async () => [] },
        salesReturn: { findMany: async () => [] },
      };

      const modRef = await Test.createTestingModule({
        imports: [AppModule],
      })
        .overrideProvider(PrismaService)
        .useValue(mockPrisma)
        .overrideProvider(BiSalesProfitService)
        .useValue({
          getSalesAnalytics: async () => ({
            summary: {
              invoicesCount: 0,
              grossSales: 0,
              discounts: 0,
              returnsExVat: 0,
              refundsTotal: 0,
              returnRatePct: 0,
              returnsCount: 0,
              netSales: 0,
              taxCollected: 0,
              averageInvoiceValue: 0,
            },
            timeSeries: [],
            breakdown: { items: [], meta: { page: 1, limit: 10, total: 0 } },
          }),
          getProfitabilityReport: async () => ({
            statement: {
              grossProfit: 0,
              operatingExpenses: 0,
              operatingResult: 0,
            },
          }),
        })
        .overrideProvider(BiInventoryPurchasingService)
        .useValue({
          getInventoryReport: async () => ({
            summary: {
              totalSkus: 0,
              totalOnHand: 0,
              totalDamaged: 0,
              totalQuarantined: 0,
              totalValuation: 0,
              lowStockCount: 0,
              outOfStockCount: 0,
              deadStockCount: 0,
              fastMovingCount: 0,
            },
            items: [],
          }),
        })
        .overrideProvider(BiFinancialService)
        .useValue({
          getFinancialBiReport: async () => ({
            balances: { physicalCashBalance: 0, bankBalance: 0 },
            dailyCashSummary: [],
            expenseCategories: [],
            monthlySummary: [],
            supplierLiabilities: [],
          }),
        })
        .compile();

      app = modRef.createNestApplication();
      app.use(cookieParser());
      app.setGlobalPrefix('api');
      app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
      await app.init();

      const login = async (email: string) => {
        const res = await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ email, password: 'PhaseI@2026!' })
          .expect(200);
        return res.body.accessToken as string;
      };

      adminToken = await login('i-admin@tala.test');
      cashierToken = await login('i-cashier@tala.test');
      deniedToken = await login('i-none@tala.test');
    });

    afterAll(async () => {
      if (app) await app.close();
    });

    it('rejects missing dashboard:view permission (403) and cross-store storeId requests (403)', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/dashboard/control-center')
        .set('Authorization', `Bearer ${deniedToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .get(`/api/v1/dashboard/control-center?storeId=${storeB}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(403);
    });

    it('enforces role-based visibility and handles empty datasets cleanly', async () => {
      const cashierRes = await request(app.getHttpServer())
        .get('/api/v1/dashboard/control-center')
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(200);

      expect(cashierRes.body.visibility.sales).toBe(true);
      expect(cashierRes.body.visibility.inventory).toBe(true);
      expect(cashierRes.body.visibility.finance).toBe(false);
      expect(cashierRes.body.visibility.profitability).toBe(false);
      expect(cashierRes.body.kpis.grossProfit).toBeNull();
      expect(cashierRes.body.kpis.bankBalance).toBeNull();
      expect(cashierRes.body.kpis.operatingResult).toBeNull();
      // Pending PO and Pending Expenses must be filtered out of Cashier's actionCenter
      expect(
        cashierRes.body.actionCenter.some(
          (a: any) =>
            a.type === 'PENDING_EXPENSE_APPROVAL' || a.type === 'PENDING_PURCHASE_APPROVAL'
        )
      ).toBe(false);

      const adminRes = await request(app.getHttpServer())
        .get('/api/v1/dashboard/control-center')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(adminRes.body.visibility.profitability).toBe(true);
      expect(adminRes.body.kpis.grossSales.value).toBe(0);
      expect(adminRes.body.kpis.discounts.value).toBe(0);
      expect(adminRes.body.salesPerformance.discounts).toBe(0);
      expect(adminRes.body.salesPerformance.discountRatePct).toBe(0);
      expect(adminRes.body.actionCenter.some((a: any) => a.type === 'PENDING_PURCHASE_APPROVAL')).toBe(true);
      expect(adminRes.body.actionCenter.some((a: any) => a.type === 'PENDING_EXPENSE_APPROVAL')).toBe(true);
    });
  });
});

