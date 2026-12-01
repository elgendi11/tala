# TALA ERP — Phase K: Production Deployment Runbook

**Version:** 1.0.0  
**Last Updated:** 2026-11-26  
**Applies To:** TALA ERP Phases A–K (`@tala/api` + `@tala/web` + PostgreSQL 16)  
**Classification:** Operations — Internal Use Only

---

> [!IMPORTANT]
> This runbook must be executed by an authorised operator. Never expose secrets in terminal output, logs, or screenshots. If any step fails, stop and follow the Rollback Procedure in Section 7.

---

## Table of Contents

1. [Pre-Deploy Checklist & Env Preparation](#1-pre-deploy-checklist--env-preparation)
2. [Standalone Build & Verification Steps](#2-standalone-build--verification-steps)
3. [Container Build & Versioning](#3-container-build--versioning)
4. [Database Migration (Internal Network)](#4-database-migration-internal-network)
5. [Deployment Sequence](#5-deployment-sequence)
6. [Post-Deploy Smoke Test](#6-post-deploy-smoke-test)
7. [Rollback Procedure](#7-rollback-procedure)
8. [Version Identification & Logs](#8-version-identification--logs)
9. [Forward-Fix Migration Policy](#9-forward-fix-migration-policy)
10. [Backup & Recovery Reference](#10-backup--recovery-reference)

---

## 1. Pre-Deploy Checklist & Env Preparation

Create `.env.production` from [`.env.example`](../.env.example) (`chmod 600 .env.production`, never committed to Git). Inside [`docker-compose.prod.yml`](../docker-compose.prod.yml), services talk over the internal Docker bridge, so `DATABASE_URL` in `.env.production` must point to `postgres:5432` (not `localhost:5433`):

```dotenv
DATABASE_URL="postgresql://tala_user:<STRONG_PASSWORD>@postgres:5432/tala_erp?schema=public&connection_limit=20&pool_timeout=10"
```

Execute every check before deploying:

| # | Check | Verification Command |
|---|---|---|
| 1.1 | `.env.production` exists with `chmod 600` and zero `CHANGE_ME` placeholders | `grep -q 'CHANGE_ME' .env.production && echo FAIL || echo OK` |
| 1.2 | `DATABASE_URL` includes `connection_limit=20` and targets `postgres:5432` | `grep -q 'connection_limit=20' .env.production && grep -q '@postgres:5432/' .env.production && echo OK` |
| 1.3 | `ENABLE_SWAGGER=false` and `NODE_ENV=production` | `grep -q 'ENABLE_SWAGGER=false' .env.production && grep -q 'NODE_ENV=production' .env.production && echo OK` |
| 1.4 | `CORS_ORIGIN` matches the exact HTTPS domain (never `*`) | `grep '^CORS_ORIGIN=https://' .env.production` |
| 1.5 | `APP_VERSION` reflects the release tag | `grep '^APP_VERSION=' .env.production` |
| 1.6 | `BACKUP_ENCRYPTION_KEY` is at least 32 characters | Set cleanly outside Git |
| 1.7 | Live database backed up before deploy | See Section 1.A |
| 1.8 | `npm audit --omit=dev` reports 0 vulnerabilities | `npm audit --omit=dev` |
| 1.9 | Unit & PostgreSQL integration tests pass | `npm --workspace=@tala/api test && npm --workspace=@tala/api run test:pg` |
| 1.10 | Host Nginx TLS template applied & valid | `sudo nginx -t` |

### 1.A — Pre-Deploy Database Backup

Before any upgrade on an existing production environment:

```bash
export BACKUP_ENCRYPTION_KEY="$(cat /etc/tala/backup.key)"
export PG_CONTAINER=tala-erp-postgres-prod
./scripts/backup-postgres.sh /var/backups/tala-erp

# Verify SHA-256 and non-zero archive
ls -lh /var/backups/tala-erp/tala_erp_*.dump.enc | tail -1
```

> [!CAUTION]
> Never proceed with a schema migration or release rollout if the pre-deploy backup fails.

---

## 2. Standalone Build & Verification Steps

Validate TypeScript, Vite, and Prisma cleanly before packaging containers:

```bash
npm ci
npm run prisma:generate
npm run prisma:validate
npm --workspace=@tala/api run build
npm run typecheck:web
npm run build:web
```

Expected outcomes:
- `apps/api/dist/main.js` compiled without TypeScript errors
- `apps/web/dist/index.html` compiled with zero `.map` source-map files
- `prisma validate` exits `0`

---

## 3. Container Build & Versioning

In [`docker-compose.prod.yml`](../docker-compose.prod.yml), both application images are tagged using `APP_VERSION`:
- `tala-erp-api:${APP_VERSION:-1.0.0}` (`infra/Dockerfile.api`)
- `tala-erp-web:${APP_VERSION:-1.0.0}` (`infra/Dockerfile.web`)

```bash
export APP_VERSION=1.0.0   # match release tag
export POSTGRES_PASSWORD="$(grep '^POSTGRES_PASSWORD=' .env.production | cut -d= -f2-)"

docker compose -f docker-compose.prod.yml --profile migrate build
docker images | grep tala-erp
```

> [!NOTE]
> Always set an explicit `APP_VERSION` matching the Git release tag so `/api/v1/health` and `X-App-Version` headers uniquely identify the live build.

---

## 4. Database Migration (Internal Network)

[`docker-compose.prod.yml`](../docker-compose.prod.yml) isolates PostgreSQL inside `tala_internal` (`internal: true`) with **zero ports exposed on the host**, and the hardened `api` runtime image (`runner` stage) runs `npm ci --omit=dev` on a read-only root filesystem without dev CLI tools.

Therefore, production migrations run using the ephemeral `migrate` service profile (which runs the `builder` stage containing the pinned `prisma` CLI and `prisma/migrations/` inside `tala_internal`):

```bash
docker compose -f docker-compose.prod.yml --profile migrate run --rm migrate
```

Verify migration status cleanly:

```bash
docker compose -f docker-compose.prod.yml --profile migrate run --rm migrate \
  npx prisma migrate status --schema=prisma/schema.prisma
```

All migrations must report `Database schema is up to date!`.

> [!CAUTION]
> Never run `prisma migrate dev` or `prisma migrate reset` against production.

---

## 5. Deployment Sequence

Follow this exact order. Each step waits for the previous dependency's health check. Note that `api` is intentionally **not** bound to a host port; external traffic reaches it via `web` (`127.0.0.1:8080`, proxying `/api/` to `http://api:4000`) behind host TLS Nginx (`host-tls.conf.template`).

```bash
# Step 1: Start PostgreSQL and wait until Docker reports healthy
docker compose -f docker-compose.prod.yml up -d postgres
docker compose -f docker-compose.prod.yml ps

# Step 2: Apply forward-only Prisma migrations via internal migrate profile
docker compose -f docker-compose.prod.yml --profile migrate run --rm migrate

# Step 3: Start API and wait until healthy
docker compose -f docker-compose.prod.yml up -d api
docker compose -f docker-compose.prod.yml ps

# Step 4: Start Web reverse-proxy SPA container (127.0.0.1:8080)
docker compose -f docker-compose.prod.yml up -d web

# Step 5: Verify SPA & API health through internal loopback proxy
curl -fsS http://127.0.0.1:8080/healthz
curl -fsS http://127.0.0.1:8080/api/v1/health
curl -fsS http://127.0.0.1:8080/api/v1/health/db
```

If this is a **brand-new initial installation**, seed base master data (store `CAI-01`, 7 roles, 140 permissions, payment methods, categories, discount rules) once after Step 2 and create your initial `SUPER_ADMIN` user securely (remember: `prisma/seed.ts` intentionally does **not** seed a default admin login password):

```bash
docker compose -f docker-compose.prod.yml --profile migrate run --rm migrate \
  npx tsx prisma/seed.ts
```

---

## 6. Post-Deploy Smoke Test

Run [`scripts/smoke-test.sh`](../scripts/smoke-test.sh) immediately against the HTTPS origin (or `http://127.0.0.1:8080` before TLS cutover) with a dedicated non-privileged smoke/pilot user or admin credential:

```bash
export BASE_URL="https://erp.example.com"
export EXPECT_SWAGGER_DISABLED=true
export SMOKE_EMAIL="pilot-operator@tala.local"
export SMOKE_PASSWORD="<operator-password>"

./scripts/smoke-test.sh
```

Expected final line:
```text
SMOKE_TEST_OK base_url=https://erp.example.com request_id=smoke-...
```

Checks verified by `smoke-test.sh`:
1. `GET /api/v1/health` returns `{"status":"ok"}` with `X-Request-Id` and `X-App-Version` headers.
2. `GET /api/v1/health/db` returns `{"database":"up"}`.
3. `GET /api/docs` returns HTTP `404` when `EXPECT_SWAGGER_DISABLED=true`.
4. Unauthenticated `GET /api/v1/auth/me` returns HTTP `401`.
5. Non-destructive flow: `login` → `auth/me` → `pos/products` → `dashboard/control-center` → `logout`.

---

## 7. Rollback Procedure

> [!WARNING]
> Evaluate whether the release ran a backward-incompatible database migration before reverting application containers.

### 7.1 — Stop API & Web Containers

```bash
docker compose -f docker-compose.prod.yml stop web api
```

### 7.2 — Restore Pre-Deploy Database Backup (If Schema Changed Incompatibly)

Only if the failed release applied a migration that is incompatible with the previous version:

```bash
export BACKUP_ENCRYPTION_KEY="$(cat /etc/tala/backup.key)"
export PG_CONTAINER=tala-erp-postgres-prod

# First verify backup integrity on an isolated DB
./scripts/restore-postgres.sh /var/backups/tala-erp/<pre-deploy-timestamp>.dump.enc --verify-isolated

# Execute explicit target restore onto live DB
./scripts/restore-postgres.sh /var/backups/tala-erp/<pre-deploy-timestamp>.dump.enc \
  --target-db tala_erp --confirm-restore
```

### 7.3 — Redeploy Previous Release Version

Set `APP_VERSION=<previous-version>` in `.env.production` / shell and start containers without `--build`:

```bash
export APP_VERSION=<previous-version>
docker compose -f docker-compose.prod.yml up -d api web
curl -fsS http://127.0.0.1:8080/api/v1/health/db
```

---

## 8. Version Identification & Logs

```bash
# Inspect version headers & payload via HTTPS or local proxy
curl -sI https://erp.example.com/api/v1/health | grep -i -E 'x-app-version|x-request-id'
curl -fsS https://erp.example.com/api/v1/health

# Tail structured JSON logs (no secrets or PII)
docker compose -f docker-compose.prod.yml logs -n 100 --no-log-prefix api
```

Look for startup event `API_STARTED`, error events (`DATABASE_ERROR`, `UNHANDLED_API_ERROR`), and telemetry (`POS_CHECKOUT_FAILED`, `AUTH_FAILURE`, `RBAC_DENIED`), all tagged with `requestId` and `version`.

---

## 9. Forward-Fix Migration Policy

Prisma does not execute automatic down-migrations (`DROP COLUMN`, type reversions). Production adheres strictly to **forward-fix SQL migrations**:
- Never edit or delete files in `prisma/migrations/` once applied to any environment.
- Never manually mutate `_prisma_migrations`.
- Author a corrective additive/altering Prisma migration cleanly in `prisma/migrations/`, validate on staging/restore drill first, take a fresh encrypted backup, and apply with `docker compose -f docker-compose.prod.yml --profile migrate run --rm migrate`.

---

## 10. Backup & Recovery Reference

- Backup automation: [`scripts/backup-postgres.sh`](../scripts/backup-postgres.sh) (`PG_CONTAINER=tala-erp-postgres-prod`, atomic `mkdir` lock, SHA-256 self-verify, optional `BACKUP_OFFSITE_CMD`, optional `ALERT_WEBHOOK_URL`)
- Restore & isolated drill: [`scripts/restore-postgres.sh`](../scripts/restore-postgres.sh)
- Full backup & DR procedures: [`docs/DATABASE_BACKUP_RESTORE_RUNBOOK.md`](./DATABASE_BACKUP_RESTORE_RUNBOOK.md)
