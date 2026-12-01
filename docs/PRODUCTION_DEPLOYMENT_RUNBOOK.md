# TALA ERP — Production Deployment Runbook

**Scope**: Backend API (`@tala/api` NestJS 10 + Prisma 5 + PostgreSQL 16) and Frontend SPA (`@tala/web` React 19 + Vite 6).

---

## 1. Environment & Secret Configuration

Copy [`.env.example`](../.env.example) to the runtime secrets manager / host `.env` and populate every value before boot. **`NODE_ENV=production` triggers strict fail-fast validation in `validateProductionConfig()` and `resolveJwtAccessSecret()` ([`env-validation.ts`](../apps/api/src/common/env-validation.ts))**: startup aborts immediately on weak or placeholder values.

| Variable | Production Requirement | Validation Rule Enforced |
|---|---|---|
| `NODE_ENV` | `production` | Enables strict config checks, `Secure` refresh cookies, `SameSite=strict` default, hides Swagger |
| `PORT` | `4000` (behind TLS proxy) | Defaults to `4000` |
| `POSTGRES_PASSWORD` | Strong random password (>= 24 chars) | Docker Compose requires via `:?POSTGRES_PASSWORD must be configured` |
| `DATABASE_URL` | `postgresql://tala_user:<PASS>@<DB_HOST>:5432/tala_erp?schema=public` | Non-empty required in production/staging |
| `JWT_ACCESS_SECRET` | `openssl rand -hex 64` | Required, `>= 32` chars, rejects `CHANGE_ME`, `dev-only`, `secret-change-me` |
| `JWT_REFRESH_SECRET` | Distinct `openssl rand -hex 64` | Required, `>= 32` chars, rejects placeholders |
| `JWT_ACCESS_EXPIRES_IN` | `15m` | Short-lived access JWT |
| `JWT_REFRESH_EXPIRES_IN` | `7d` | Rotated SHA-256 hashed single-use token |
| `CORS_ORIGIN` | Exact comma-separated origin(s), e.g. `https://erp.example.com` | Required in production/staging; `*` is rejected |
| `COOKIE_SAMESITE` | `strict` (or `lax` if cross-subdomain) | Defaults to `strict` when `NODE_ENV=production` |
| `ENABLE_SWAGGER` | `false` | `/api/docs` only mounted if `NODE_ENV !== 'production'` or `ENABLE_SWAGGER=true` |
| `BACKUP_ENCRYPTION_KEY` | Strong passphrase (>= 32 chars) | Required by encrypted backup/restore scripts |

---

## 2. TLS Termination & Reverse Proxy Requirements (Nginx Example)

TALA API binds plain HTTP on `PORT=4000` and sets `expressApp.set('trust proxy', 1)` in [`main.ts`](../apps/api/src/main.ts) so `req.ip`, `ThrottlerGuard` rate limits, and audit logs use the client IP forwarded by the reverse proxy. **Never expose port `4000` or PostgreSQL port `5432`/`5433` directly to the public internet.**

Configure Nginx (or Cloud Load Balancer / Caddy) in front of `@tala/web` static assets and `@tala/api`:

```nginx
server {
    listen 80;
    server_name erp.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name erp.example.com;

    ssl_certificate     /etc/letsencrypt/live/erp.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/erp.example.com/privkey.pem;
    ssl_protocols       TLSv1.2 TLSv1.3;

    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "DENY" always;

    client_max_body_size 1m;

    # Frontend static SPA bundle (built from apps/web/dist with sourcemap: false)
    root /var/www/tala-web;
    index index.html;

    location /api/ {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Origin $http_origin;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

> **Cookie note**: Serving `@tala/web` and `/api/` from the same `https://erp.example.com` origin enables `HttpOnly; Secure; SameSite=strict` refresh cookies cleanly with `CORS_ORIGIN=https://erp.example.com`.

---

## 3. Build, Migration & Release Procedure

1. **Validate Schema & Take Pre-Deploy Backup**:
   ```bash
   npm run prisma:validate
   ./scripts/backup-postgres.sh /var/backups/tala-erp
   ```
2. **Apply Database Migrations**:
   ```bash
   npx prisma migrate deploy --schema=prisma/schema.prisma
   ```
   *(Greenfield initial setup only: run `npm run prisma:seed` once to bootstrap default store/RBAC roles and then rotate initial default credentials immediately.)*
3. **Build Backend & Frontend Artifacts**:
   ```bash
   npm ci
   npx prisma generate --schema=prisma/schema.prisma
   npm --workspace=@tala/api run build
   npm run typecheck:web && npm run build:web
   ```
   Confirm `apps/web/dist/assets` contains zero `.map` files (`build.sourcemap: false` in [`vite.config.ts`](../apps/web/vite.config.ts)).
4. **Start / Restart API Process**:
   ```bash
   NODE_ENV=production node apps/api/dist/main.js
   ```
   `app.enableShutdownHooks()` drains in-flight connections cleanly on `SIGTERM` / `SIGINT`.

---

## 4. Health Checks, Observability & Alerting

- **Liveness Probe** (public): `GET /api/v1/health`
  - Returns `200`: `{"status":"ok","service":"tala-api","uptimeSeconds":<int>,"timestamp":"<ISO>"}`
- **Database Readiness Probe** (public): `GET /api/v1/health/db`
  - Executes `SELECT 1` via Prisma. Returns `200` `{"status":"ok","database":"up","latencyMs":<int>,"timestamp":"<ISO>"}` or `503 ServiceUnavailableException` (`{"status":"error","database":"down"}`).
- **Structured Error & Security Event Logs**:
  - `GlobalExceptionFilter` catches unhandled errors, maps Prisma `P2002` -> `409` and `P2003` -> `400`, suppresses internal stack traces/SQL strings from HTTP `500` payloads, and logs redacted JSON (`UNHANDLED_API_ERROR`) with sensitive request keys masked as `[REDACTED]` (`password`, `currentPassword`, `newPassword`, `refreshToken`, `accessToken`, `authorization`, `cookie`).
  - `AuditService` logs critical structured JSON (`AUDIT_LOG_PERSIST_FAILED`) if audit trail persistence fails.
  - Auth lockout logs `AUTH_ACCOUNT_LOCKED` after `5` failed attempts within a `15`-minute window (`429 Too Many Requests` returned to client).

### Recommended Alerts
1. `GET /api/v1/health/db != 200` for > 30s -> Page on-call immediately.
2. Spike in `UNHANDLED_API_ERROR` (`status >= 500`) or any occurrence of `AUDIT_LOG_PERSIST_FAILED` -> Alert engineering/security.
3. Repeated `AUTH_ACCOUNT_LOCKED` events -> Notify store security/admin.
4. Daily backup script failure or stale timestamp (> 26h) -> Alert ops.

---

## 5. Multi-Store Deployment Boundary

`Product`, `Supplier`, and `Customer` act as shared merchant-level catalogs (`BranchScoped` models such as `PurchaseOrder`, `PurchaseInvoice`, `PurchaseReturn`, `SupplierPayment`, `CashShift`, `SalesInvoice`, `SalesReturn`, `InventoryBalance`, `Expense`, `RevenueEntry`, and `FinancialMovement` enforce `storeId` scoping). **Deploy one database cluster per legal merchant/company**; use multi-store solely for branches belonging to the same organization.

