import 'reflect-metadata';
import { INestApplication, Logger, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { GlobalExceptionFilter } from '../common/global-exception.filter';
import { requestContextMiddleware } from '../common/request-context.middleware';

describe('Phase K: Observability, Correlation IDs, Version Tags & Telemetry Safety', () => {
  let app: INestApplication;
  let cashierToken: string;
  let adminToken: string;
  const loggedMessages: string[] = [];
  const origWarn = Logger.prototype.warn;
  const origError = Logger.prototype.error;

  beforeAll(async () => {
    process.env.APP_VERSION = '2.4.0-pilot';
    const pwHash = await argon2.hash('PilotTest@2026!', { type: argon2.argon2id });

    const mockPrisma: any = {
      user: {
        findUnique: async ({ where }: any) => {
          if (where.email === 'cashier-k@tala.test' || where.id === 'u-cashier-k') {
            return {
              id: 'u-cashier-k',
              storeId: '11111111-1111-4111-8111-111111111111',
              email: 'cashier-k@tala.test',
              passwordHash: pwHash,
              fullName: 'Pilot Cashier',
              fullNameAr: 'كاشير التجربة',
              isActive: true,
              failedLoginAttempts: 0,
              lockedUntil: null,
              roles: [
                {
                  role: {
                    code: 'CASHIER',
                    permissions: [
                      { permission: { code: 'pos:view' } },
                      { permission: { code: 'pos:create' } },
                    ],
                  },
                },
              ],
            };
          }
          if (where.email === 'admin-k@tala.test' || where.id === 'u-admin-k') {
            return {
              id: 'u-admin-k',
              storeId: '11111111-1111-4111-8111-111111111111',
              email: 'admin-k@tala.test',
              passwordHash: pwHash,
              fullName: 'Pilot Admin',
              fullNameAr: 'مدير التجربة',
              isActive: true,
              failedLoginAttempts: 0,
              lockedUntil: null,
              roles: [
                {
                  role: {
                    code: 'SUPER_ADMIN',
                    permissions: [],
                  },
                },
              ],
            };
          }
          return null;
        },
        update: async ({ data }: any) => data,
      },
      refreshToken: {
        create: async ({ data }: any) => data,
      },
      product: {
        findUnique: async () => {
          const err: any = new Error('Connection terminated unexpectedly host=10.0.0.5');
          err.code = 'P1001';
          throw err;
        },
      },
      auditLog: {
        create: async ({ data }: any) => data,
      },
      $queryRaw: async () => [{ '?column?': 1 }],
    };

    Logger.prototype.warn = function (msg: unknown, ...rest: unknown[]) {
      loggedMessages.push(String(msg));
      return origWarn.call(this, msg, ...rest);
    };
    Logger.prototype.error = function (msg: unknown, ...rest: unknown[]) {
      loggedMessages.push(String(msg));
      return origError.call(this, msg, ...rest);
    };

    const modRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .compile();

    app = modRef.createNestApplication();
    app.use(requestContextMiddleware);
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'cashier-k@tala.test', password: 'PilotTest@2026!' })
      .expect(200);
    cashierToken = login.body.accessToken;

    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin-k@tala.test', password: 'PilotTest@2026!' })
      .expect(200);
    adminToken = adminLogin.body.accessToken;
  });

  afterAll(async () => {
    Logger.prototype.warn = origWarn;
    Logger.prototype.error = origError;
    delete process.env.APP_VERSION;
    if (app) await app.close();
  });

  it('propagates valid X-Request-Id, sanitizes invalid IDs, and returns APP_VERSION on headers and health endpoints', async () => {
    const validId = 'pilot-req-2026-0001';
    const res = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('X-Request-Id', validId)
      .expect(200);

    expect(res.headers['x-request-id']).toBe(validId);
    expect(res.headers['x-app-version']).toBe('2.4.0-pilot');
    expect(res.body.version).toBe('2.4.0-pilot');

    const badReqRes = await request(app.getHttpServer())
      .get('/api/v1/health/db')
      .set('X-Request-Id', 'bad/id with spaces!')
      .expect(200);

    expect(badReqRes.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/i);
    expect(badReqRes.body.database).toBe('up');
    expect(badReqRes.body.version).toBe('2.4.0-pilot');
  });

  it('emits structured correlation logs for auth (401), RBAC (403), POS checkout failures, and DB errors without leaking secrets', async () => {
    loggedMessages.length = 0;

    // 401 AUTH_FAILURE
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('X-Request-Id', 'corr-auth-401')
      .expect(401);

    // 403 RBAC_DENIED (cashier lacks users:view)
    await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${cashierToken}`)
      .set('X-Request-Id', 'corr-rbac-403')
      .expect(403);

    // POS_CHECKOUT_FAILED (400 malformed checkout without leaking card/secrets)
    await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${cashierToken}`)
      .set('X-Request-Id', 'corr-pos-fail')
      .send({ items: [], payments: [] })
      .expect(400);

    // DATABASE_ERROR sanitized 500 with requestId
    // Uses adminToken: SUPER_ADMIN bypasses permission check so the mock DB error is reached
    const dbErrRes = await request(app.getHttpServer())
      .get('/api/v1/products/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Request-Id', 'corr-db-500')
      .expect(500);

    expect(dbErrRes.body.requestId).toBe('corr-db-500');
    expect(dbErrRes.body.message).toBe('Internal server error');

    const joined = loggedMessages.join('\n');
    expect(joined).toContain('"event":"AUTH_FAILURE"');
    expect(joined).toContain('"requestId":"corr-auth-401"');
    expect(joined).toContain('"event":"RBAC_DENIED"');
    expect(joined).toContain('"requestId":"corr-rbac-403"');
    expect(joined).toContain('"event":"POS_CHECKOUT_FAILED"');
    expect(joined).toContain('"requestId":"corr-pos-fail"');
    expect(joined).toContain('"event":"DATABASE_ERROR"');
    expect(joined).toContain('"prismaCode":"P1001"');

    // Never leak tokens or passwords into operational logs
    expect(joined).not.toContain(cashierToken);
    expect(joined).not.toContain(adminToken);
    expect(joined).not.toContain('PilotTest@2026!');
  });
});
