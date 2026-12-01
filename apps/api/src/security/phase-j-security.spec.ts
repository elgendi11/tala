import 'reflect-metadata';
import { ForbiddenException, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { GlobalExceptionFilter } from '../common/global-exception.filter';
import {
  isAllowedOrigin,
  resolveJwtAccessSecret,
  validateProductionConfig,
} from '../common/env-validation';

describe('Phase J: Security Controls, Hardening & Error Sanitization Suite', () => {
  describe('Production Secret & Env Startup Validation (SEC-01)', () => {
    const origEnv = { ...process.env };

    afterEach(() => {
      process.env = { ...origEnv };
    });

    it('throws fatal error in production when JWT_ACCESS_SECRET is missing, weak, or placeholder', () => {
      process.env.NODE_ENV = 'production';
      delete process.env.JWT_ACCESS_SECRET;
      expect(() => resolveJwtAccessSecret()).toThrow(/FATAL SECURITY ERROR/);

      process.env.JWT_ACCESS_SECRET = 'CHANGE_ME_ACCESS_SECRET_12345678901234';
      expect(() => resolveJwtAccessSecret()).toThrow(/FATAL SECURITY ERROR/);

      process.env.JWT_ACCESS_SECRET = 'short-secret';
      expect(() => resolveJwtAccessSecret()).toThrow(/FATAL SECURITY ERROR/);

      process.env.JWT_ACCESS_SECRET = 'a'.repeat(64);
      expect(resolveJwtAccessSecret()).toBe('a'.repeat(64));
    });

    it('rejects wildcard CORS or weak refresh secrets in production', () => {
      process.env.NODE_ENV = 'production';
      process.env.DATABASE_URL = 'postgresql://u:p@db:5432/tala';
      process.env.JWT_ACCESS_SECRET = 'a'.repeat(64);
      process.env.JWT_REFRESH_SECRET = 'b'.repeat(64);
      process.env.CORS_ORIGIN = '*';
      expect(() => validateProductionConfig()).toThrow(/CORS_ORIGIN/);

      process.env.CORS_ORIGIN = 'https://erp.tala.luxury';
      expect(() => validateProductionConfig()).not.toThrow();

      process.env.ALLOW_LAN_ORIGINS = 'true';
      expect(isAllowedOrigin('https://10.10.3.120:8443')).toBe(true);
      expect(isAllowedOrigin('https://Mahmouds-MacBook-Pro.local:8443')).toBe(true);
      expect(isAllowedOrigin('http://10.10.3.120:8443')).toBe(false);
      expect(isAllowedOrigin('https://attacker.example.com')).toBe(false);
    });
  });

  describe('API Security Controls (Lockout, CSRF Origin, XSS URI, Health, Redacted Errors)', () => {
    let app: INestApplication;
    let adminToken: string;
    const storeA = '11111111-1111-4111-8111-111111111111';
    const storeB = '22222222-2222-4222-8222-222222222222';
    let dbUp = true;

    beforeAll(async () => {
      const pwHash = await argon2.hash('SecTest@2026!', { type: argon2.argon2id });
      const users: any[] = [
        {
          id: 'u-sec-admin',
          storeId: storeA,
          email: 'sec-admin@tala.test',
          passwordHash: pwHash,
          fullName: 'Sec Admin',
          fullNameAr: 'مدير أمان',
          isActive: true,
          roles: [{ role: { code: 'SUPER_ADMIN', permissions: [] } }],
        },
        {
          id: 'u-sec-lock',
          storeId: storeA,
          email: 'lock-target@tala.test',
          passwordHash: pwHash,
          fullName: 'Lock Target',
          fullNameAr: 'هدف القفل',
          isActive: true,
          roles: [{ role: { code: 'CASHIER', permissions: [] } }],
        },
      ];
      const auditLogs: any[] = [];
      const refreshTokens: any[] = [];

      const mockPrisma: any = {
        user: {
          findUnique: async ({ where }: any) =>
            users.find((u) => (where.id ? u.id === where.id : u.email === where.email)) ?? null,
          update: async ({ where, data }: any) => ({ ...users.find((u) => u.id === where.id), ...data }),
        },
        refreshToken: {
          create: async ({ data }: any) => {
            refreshTokens.push(data);
            return data;
          },
          findUnique: async () => null,
        },
        cashShift: {
          findFirst: async ({ where }: any) => {
            if (where.id === '33333333-3333-4333-8333-333333333331' && where.storeId === storeA) {
              return { id: where.id, storeId: storeA, status: 'OPEN', openedById: 'u-sec-admin' };
            }
            return null;
          },
        },
        supplier: {
          findUnique: async () => ({ id: '44444444-4444-4444-8444-444444444441', name: 'Sup', balance: 500 }),
        },
        purchaseInvoice: {
          findFirst: async ({ where }: any) => {
            // Only exists in storeB, so storeA query with storeId must return null!
            if (where.storeId === storeB) return { id: where.id, storeId: storeB };
            return null;
          },
        },
        supplierPayment: {
          findUnique: async () => null,
        },
        product: {
          findUnique: async () => {
            throw new Error('RAW_SENSITIVE_SQL_DETAIL: password=secret_internal_db');
          },
        },
        auditLog: {
          create: async ({ data }: any) => {
            auditLogs.push(data);
            return data;
          },
        },
        $queryRaw: async () => {
          if (!dbUp) throw new Error('Connection refused');
          return [{ '?column?': 1 }];
        },
        $transaction: async (fn: any) => (typeof fn === 'function' ? fn(mockPrisma) : Promise.all(fn)),
      };

      const modRef = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(PrismaService)
        .useValue(mockPrisma)
        .compile();

      app = modRef.createNestApplication();
      app.use(cookieParser());
      app.setGlobalPrefix('api');
      app.useGlobalFilters(new GlobalExceptionFilter());
      app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
      await app.init();

      const login = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'sec-admin@tala.test', password: 'SecTest@2026!' })
        .expect(200);
      adminToken = login.body.accessToken;
    });

    afterAll(async () => {
      if (app) await app.close();
    });

    it('rejects dangerous javascript: / data: URIs on expenses & product images (SEC-04)', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/expenses')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          categoryId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
          vendor: 'XSS Vendor',
          amount: 100,
          attachmentUrl: 'javascript:alert(document.cookie)',
        })
        .expect(400);

      await request(app.getHttpServer())
        .post('/api/v1/products/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1/images')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          url: 'data:text/html,<script>alert(1)</script>',
        })
        .expect(400);
    });

    it('blocks cross-origin cookie refresh attempts and cross-store purchase invoice payments (SEC-02, SEC-05)', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Origin', 'https://attacker.example.com')
        .send({})
        .expect(403);

      // Cross-store invoice payment returns 404 (not found for actor's storeA)
      await request(app.getHttpServer())
        .post('/api/v1/supplier-payments')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          supplierId: '44444444-4444-4444-8444-444444444441',
          purchaseInvoiceId: '55555555-5555-4555-8555-555555555551',
          amount: 100,
          method: 'BANK_TRANSFER',
          idempotencyKey: 'sec-idor-1',
        })
        .expect(404);
    });

    it('rejects unverified approvedById spoofing on cash shift movement (SEC-03)', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/cash-shifts/33333333-3333-4333-8333-333333333331/movements')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          type: 'CASH_OUT',
          amount: 50,
          reason: 'Petty cash',
          approvedById: '99999999-9999-4999-8999-999999999999',
        })
        .expect(403);
    });

    it('sanitizes unexpected 500 internal errors without leaking DB details and serves health probes (SEC-07)', async () => {
      const errRes = await request(app.getHttpServer())
        .get('/api/v1/products/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(500);
      expect(errRes.body.message).toBe('Internal server error');
      expect(JSON.stringify(errRes.body)).not.toContain('RAW_SENSITIVE_SQL_DETAIL');

      const live = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
      expect(live.body.status).toBe('ok');

      const readyUp = await request(app.getHttpServer()).get('/api/v1/health/db').expect(200);
      expect(readyUp.body.database).toBe('up');

      dbUp = false;
      await request(app.getHttpServer()).get('/api/v1/health/db').expect(503);
      dbUp = true;
    });

    it('locks account temporarily after 5 failed login attempts (SEC-06)', async () => {
      for (let i = 0; i < 4; i++) {
        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ email: 'lock-target@tala.test', password: 'WrongPassword!1' })
          .expect(401);
      }
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'lock-target@tala.test', password: 'WrongPassword!1' })
        .expect(429);
    });
  });
});

