import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import {
  computeProfitabilityStatement,
  formatCsvWithBom,
  normalizeDateBounds,
} from './dto/reports.dto';

describe('Phase H: Reporting & BI Utilities + RBAC Unit Tests', () => {
  describe('Pure Financial & CSV & Date Boundary Helpers', () => {
    it('normalizes date-only boundaries to inclusive UTC start/end and keeps ISO timestamps exact', () => {
      const dateOnly = normalizeDateBounds('2026-11-25', '2026-11-25');
      expect(dateOnly.fromDate?.toISOString()).toBe('2026-11-25T00:00:00.000Z');
      expect(dateOnly.toDate?.toISOString()).toBe('2026-11-25T23:59:59.999Z');

      const exactIso = normalizeDateBounds('2026-11-25T08:30:00.000Z', '2026-11-25T16:45:00.000Z');
      expect(exactIso.fromDate?.toISOString()).toBe('2026-11-25T08:30:00.000Z');
      expect(exactIso.toDate?.toISOString()).toBe('2026-11-25T16:45:00.000Z');
    });

    it('computes decimal-safe profitability statement with explicit Operating Result label', () => {
      const stmt = computeProfitabilityStatement({
        grossSales: 10000.55,
        discounts: 500.55,
        salesReturnsExVat: 1000,
        grossCogs: 4200,
        returnedResellableCogs: 400,
        otherOperatingRevenue: 600,
        operatingExpenses: 1800,
      });

      expect(stmt.netSales).toBe(8500); // 10000.55 - 500.55 - 1000
      expect(stmt.cogs).toBe(3800); // 4200 - 400
      expect(stmt.grossProfit).toBe(4700); // 8500 - 3800
      expect(stmt.grossMarginPct).toBe(55.29); // (4700 / 8500) * 100
      expect(stmt.operatingResult).toBe(3500); // 4700 + 600 - 1800
      expect(stmt.operatingResultLabel).toContain('Operating Result');
      expect(stmt.operatingResultLabel.toLowerCase()).not.toContain('net profit');
    });

    it('formats CSV with UTF-8 BOM, Arabic characters, RFC-4180 quotes, and formula escaping', () => {
      const csv = formatCsvWithBom(
        ['Product', 'المنتج', 'Net Sales'],
        [
          ['Royal "Gold" Ring', 'خاتم ذهبي فاخر', 4500],
          ['=SUM(A1)', 'عرض خاص', 100],
        ]
      );

      expect(csv.startsWith('\uFEFF')).toBe(true);
      expect(csv).toContain('"Royal ""Gold"" Ring","خاتم ذهبي فاخر","4500"');
      expect(csv).toContain('"\'=SUM(A1)"');
    });
  });

  describe('Controller Endpoints & RBAC Enforcement (HTTP Mock Double)', () => {
    let app: INestApplication;
    let viewerToken: string;
    let deniedToken: string;

    beforeAll(async () => {
      const pwHash = await argon2.hash('PhaseH@2026!', { type: argon2.argon2id });
      const users = [
        {
          id: 'u-bi',
          storeId: '11111111-1111-4111-8111-111111111111',
          email: 'bi-viewer@tala.test',
          passwordHash: pwHash,
          fullName: 'BI Analyst',
          fullNameAr: 'محلل بيانات',
          isActive: true,
          roles: [
            {
              role: {
                code: 'ANALYST',
                permissions: [
                  { permission: { code: 'reports:view' } },
                  { permission: { code: 'reports:export' } },
                ],
              },
            },
          ],
        },
        {
          id: 'u-no',
          storeId: '11111111-1111-4111-8111-111111111111',
          email: 'no-reports@tala.test',
          passwordHash: pwHash,
          fullName: 'Cashier',
          fullNameAr: 'كاشير',
          isActive: true,
          roles: [
            {
              role: {
                code: 'CASHIER',
                permissions: [{ permission: { code: 'pos:view' } }],
              },
            },
          ],
        },
      ];

      const mockPrisma: any = {
        user: {
          findUnique: async ({ where }: any) =>
            users.find((u) => (where.id ? u.id === where.id : u.email === where.email)) ?? null,
          findMany: async () => [],
          update: async ({ where, data }: any) => {
            const u = users.find((x) => x.id === where.id);
            return { ...u, ...data };
          },
        },
        refreshToken: { create: async ({ data }: any) => data },
        category: { findMany: async () => [] },
        brand: { findMany: async () => [] },
        product: { findMany: async () => [] },
        supplier: { findMany: async () => [] },
        customer: { findMany: async () => [] },
        paymentMethod: { findMany: async () => [] },
        cashShift: { findMany: async () => [] },
        payment: { findMany: async () => [] },
        supplierPayment: { findMany: async () => [] },
        financialMovement: { findMany: async () => [] },
        $queryRaw: async (sqlObj: any) => {
          const text = Array.isArray(sqlObj?.strings) ? sqlObj.strings.join(' ') : '';
          if (text.includes('inv_periods')) {
            return [
              {
                periodDate: new Date('2026-11-25T00:00:00.000Z'),
                invoicesCount: 2,
                returnsCount: 1,
                grossSales: '2000.00',
                discounts: '100.00',
                returnsExVat: '200.00',
                refundsTotal: '228.00',
                taxCollected: '266.00',
                netSales: '1700.00',
              },
            ];
          }
          if (text.includes('grossSales') && text.includes('taxCollected')) {
            return [
              {
                invoicesCount: 2,
                discountedInvoicesCount: 1,
                grossSales: '2000.00',
                discounts: '100.00',
                taxCollected: '266.00',
                netBeforeReturns: '1900.00',
                grossCogs: '900.0000',
              },
            ];
          }
          if (text.includes('returnsExVat') && text.includes('returnedResellableCogs')) {
            return [
              {
                returnsCount: 1,
                refundsTotal: '228.00',
                returnsExVat: '200.00',
                returnedResellableCogs: '100.0000',
                salesReturnsExVat: '200.00',
              },
            ];
          }
          if (text.includes('operatingExpenses')) {
            return [{ operatingExpenses: '300.00' }];
          }
          if (text.includes('otherOperatingRevenue')) {
            return [{ otherOperatingRevenue: '150.00' }];
          }
          if (text.includes('totalValuation')) {
            return [
              {
                totalSkus: 3,
                totalOnHand: 25,
                totalReserved: 0,
                totalDamaged: 1,
                totalQuarantined: 0,
                totalValuation: '2500.00',
                lowStockCount: 1,
                outOfStockCount: 0,
                damagedQuarantinedSkus: 1,
                fastMovingCount: 2,
                slowMovingCount: 1,
                deadStockCount: 0,
              },
            ];
          }
          if (text.includes('"labelAr"') && text.includes('"grossProfit"')) {
            return [
              {
                key: 'p1',
                label: 'Diamond Watch',
                labelAr: 'ساعة ألماس',
                invoicesCount: 2,
                unitsSold: 2,
                unitsReturned: 0,
                grossSales: '2000.00',
                discounts: '100.00',
                returnsExVat: '200.00',
                netSales: '1700.00',
                cogs: '800.00',
                grossProfit: '900.00',
                totalRows: 1,
              },
            ];
          }
          return [];
        },
      };

      const modRef = await Test.createTestingModule({
        imports: [AppModule],
      })
        .overrideProvider(PrismaService)
        .useValue(mockPrisma)
        .compile();

      app = modRef.createNestApplication();
      app.use(cookieParser());
      app.setGlobalPrefix('api');
      app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
      await app.init();

      const login = async (email: string) => {
        const res = await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ email, password: 'PhaseH@2026!' })
          .expect(200);
        return res.body.accessToken as string;
      };

      viewerToken = await login('bi-viewer@tala.test');
      deniedToken = await login('no-reports@tala.test');
    });

    afterAll(async () => {
      if (app) await app.close();
    });

    it('blocks unauthorized users with 403 on BI endpoints and exports', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/reports/sales-analytics')
        .set('Authorization', `Bearer ${deniedToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .get('/api/v1/reports/export?section=profitability')
        .set('Authorization', `Bearer ${deniedToken}`)
        .expect(403);
    });

    it('returns BI analytics and UTF-8 BOM Arabic CSV exports for authorized users', async () => {
      const salesRes = await request(app.getHttpServer())
        .get('/api/v1/reports/sales-analytics')
        .set('Authorization', `Bearer ${viewerToken}`)
        .expect(200);
      expect(salesRes.body.summary.netSales).toBe(1700);

      const invRes = await request(app.getHttpServer())
        .get('/api/v1/reports/inventory')
        .set('Authorization', `Bearer ${viewerToken}`)
        .expect(200);
      expect(invRes.body.valuationMethod).toBe('MWAC');
      expect(invRes.body.summary.totalValuation).toBe(2500);

      const csvRes = await request(app.getHttpServer())
        .get('/api/v1/reports/export?section=profitability')
        .set('Authorization', `Bearer ${viewerToken}`)
        .expect(200);
      expect(csvRes.headers['content-type']).toContain('text/csv');
      expect(csvRes.text.startsWith('\uFEFF')).toBe(true);
      expect(csvRes.text).toContain('ساعة ألماس');
    });
  });
});
