# TALA ERP — Phase K.1: Production Deployment Evidence Report

**Audit Type:** Independent Production Readiness & Deployment Verification Audit  
**Date:** 2026-11-26  
**Target Workspace:** `/Users/mahmoudelgendi/tala erp system /`  
**Scope:** Phases A–K Production Deployment Artifacts vs. Live Runtime State  
**Deployment Verdict:** **NO-GO** *(Infrastructure and application stack are configured in code, NOT deployed or running in production)*

---

## 1. Evidence Classification Methodology

Every control in this audit is evaluated across four strictly separated states. A documented or code-level control is **never** counted as operationally verified without live runtime proof:

| State | Criteria |
|---|---|
| **Configured** | Defined in source code, Dockerfiles, Nginx templates, Compose files, or `.env.example` |
| **Deployed** | Production artifacts built (Docker images, host reverse proxy vhost, `.env.production` secrets provisioned, production DB schema migrated) |
| **Running** | Production containers and services actively up, listening on intended endpoints, and healthy |
| **Verified** | Live functional/security check executed against the deployed production endpoint with observed pass result |

---

## 2. Live Host & Runtime Inspection Evidence

All runtime checks were executed directly on the host machine on **2026-11-26**:

### 2.1 Docker Containers (`docker ps -a`)

| Container Name | Image | Observed Status | Observed Ports | Assessment |
|---|---|---|---|---|
| `tala-erp-postgres` | `postgres:16-alpine` | `Up 9 hours (healthy)` | `0.0.0.0:5433->5432/tcp`, `[::]:5433->5432/tcp` | Development Compose container (`docker-compose.yml`), **not** isolated production DB |
| `tala-erp-postgres-prod` | — | **Not present** | — | Configured in `docker-compose.prod.yml`; **NOT DEPLOYED** |
| `tala-erp-api-prod` | — | **Not present** | — | Configured in `docker-compose.prod.yml`; **NOT DEPLOYED** |
| `tala-erp-migrate-prod` | — | **Not present** | — | Configured in `docker-compose.prod.yml` (`migrate` profile); **NOT DEPLOYED** |
| `tala-erp-web-prod` | — | **Not present** | — | Configured in `docker-compose.prod.yml`; **NOT DEPLOYED** |
| `postgres`, `shopegram_redis`, `shopegram_postgres` | Other host stacks | Exited / Up 5 weeks | `6379`, `5432` | Unrelated pre-existing host containers |

### 2.2 Docker Images & Networks

- **`docker images | grep -i tala`:** Returned `NO_TALA_IMAGES`. Neither `tala-erp-api` (`infra/Dockerfile.api`) nor `tala-erp-web` (`infra/Dockerfile.web`) has been built.
- **`docker network ls | grep -i tala`:** Only `talaerpsystem_default` (`bridge`, dev Compose) exists. Production networks `tala_internal` (`internal: true`) and `tala_edge` (`bridge`) from `docker-compose.prod.yml` have **NOT** been created.

### 2.3 Environment Configuration (`.env` vs `.env.production`)

- **`.env.production`:** **MISSING** (`[ -f .env.production ]` returned missing).
- **`.env` (Active local dev file — secret values redacted):**
  - `NODE_ENV=development`
  - `PORT=4000`
  - `CORS_ORIGIN=http://localhost:5173`
  - `DATABASE_URL` targets `@localhost:5433/tala_erp?schema=public` (**without** `?connection_limit=20&pool_timeout=10`)
  - `DEFAULT_CURRENCY=EGP`, `DEFAULT_LANGUAGE=ar`, `DEFAULT_VAT_RATE=0.14`
  - Keys present in [`.env.example`](../.env.example) but **absent** from `.env`: `APP_VERSION`, `COOKIE_SAMESITE`, `ENABLE_SWAGGER`, `LOG_HTTP_ACCESS`, `PG_CONTAINER`, `BACKUP_ENCRYPTION_KEY`, `BACKUP_RETENTION_DAYS`, `BACKUP_OFFSITE_CMD`, `ALERT_WEBHOOK_URL`.
- **Production fail-fast validation ([`apps/api/src/common/env-validation.ts`](../apps/api/src/common/env-validation.ts)):** Code is implemented and enforces non-placeholder secrets, explicit `CORS_ORIGIN`, and warns if `DATABASE_URL` omits `connection_limit=` when `NODE_ENV` is `production` or `staging`. Inactive in current `NODE_ENV=development` workspace.

### 2.4 Listening Ports, Reverse Proxy & TLS

- **`lsof -iTCP -sTCP:LISTEN -nP`:**
  - Port `5433` (`tala-erp-postgres` dev container bound on `*`, i.e., `0.0.0.0:5433`)
  - Ports `5432` and `6379` (unrelated `shopegram_*` containers)
  - Port `5175` (a local Node listener on `::1:5175`)
  - **Not listening:** Port `4000` (API), Port `8080` (Nginx SPA container proxy), Port `80` (HTTP redirect), Port `443` (HTTPS TLS termination).
- **Host Nginx:** `NO_HOST_NGINX` (`nginx` binary is not installed on host).
- **TLS Certificates:** `NO_TLS_CERTS` (no certs in `/etc/letsencrypt/live/` or `infra/nginx/certs/`).

### 2.5 PostgreSQL Content & Connectivity (`tala_erp`)

Direct query against `tala-erp-postgres` (`tala_erp`):

- **Connectivity:** Dev PostgreSQL 16 container is reachable and healthy on `localhost:5433`. Production `postgres:5432` on isolated `tala_internal` network does **not** exist.
- **Database State:**
  - `stores`: 1 (`CAI-01`, `defaultCurrency=EGP`, `defaultLanguage=ar`, `defaultTaxRate=0.1400`, `allowNegativeStock=false`)
  - `roles`: 7 (`ACCOUNTANT`, `CASHIER`, `INVENTORY_MANAGER`, `OWNER`, `SALES_EMPLOYEE`, `STORE_MANAGER`, `SUPER_ADMIN`) — **`assigned_users = 0` for all 7 roles**
  - `users`: **0**
  - `products`: **0**, `product_variants`: **0**
  - `sales_invoices`: **0**, `purchase_orders`: **0**, `expenses`: **0**, `audit_logs`: **0**

---

## 3. Control-by-Control Status Matrix

| # | Verification Area | Configured | Deployed | Running | Verified (Prod) | Observed Evidence & Notes |
|---|---|---|---|---|---|---|
| 1 | **Docker Production Containers** | ✅ [`docker-compose.prod.yml`](../docker-compose.prod.yml) | ❌ | ❌ | ❌ | Only dev `tala-erp-postgres` exists; `NO_TALA_IMAGES` |
| 2 | **PostgreSQL Production Connectivity** | ✅ `postgres:5432` in prod config | ❌ | ❌ | ❌ | Only dev DB on `0.0.0.0:5433` running; `tala_erp-postgres-prod` absent |
| 3 | **HTTPS & TLS Certificate Validity** | ✅ [`host-tls.conf.template`](../infra/nginx/host-tls.conf.template) | ❌ | ❌ | ❌ | `NO_TLS_CERTS`; no domain cert provisioned |
| 4 | **Reverse Proxy Configuration** | ✅ [`spa-proxy.conf`](../infra/nginx/spa-proxy.conf) & host template | ❌ | ❌ | ❌ | `NO_HOST_NGINX`; container proxy (`127.0.0.1:8080`) not deployed |
| 5 | **Production Environment Variables** | ✅ [`.env.example`](../.env.example) & [`env-validation.ts`](../apps/api/src/common/env-validation.ts) | ❌ | ❌ | ❌ | `MISSING_.env.production`; active `.env` is `NODE_ENV=development` |
| 6 | **Secure Cookie Behavior** | ✅ [`auth.controller.ts`](../apps/api/src/auth/auth.controller.ts#L37-L48) (`httpOnly`, `secure: prod`, `sameSite`, origin/fetch-site checks) | ❌ | ❌ | ❌ | In isolated dev-env boot test, cookie observed was `HttpOnly; SameSite=Lax` (**without** `Secure` because `NODE_ENV=development`); prod `Secure`/`SameSite=Strict` not verified over TLS |
| 7 | **CORS Restrictions** | ✅ [`main.ts`](../apps/api/src/main.ts#L36-L49) & `validateProductionConfig()` | ❌ | ❌ | ❌ | Active `.env` allows `http://localhost:5173`; production HTTPS origin allowlist not deployed |
| 8 | **Database Network Isolation** | ✅ `tala_internal` (`internal: true`) in `docker-compose.prod.yml` | ❌ | ❌ | ❌ | `tala_internal`/`tala_edge` networks not created; dev DB exposes `0.0.0.0:5433` on host |
| 9 | **API Health & Readiness Endpoints** | ✅ `/api/v1/health` & `/api/v1/health/db` in [`health.controller.ts`](../apps/api/src/health/health.controller.ts) | ❌ | ❌ | ❌ | Port `4000` & `8080` not listening; endpoints unreachable on host. *(Responded `200 OK` only inside isolated ephemeral in-process test)* |
| 10 | **Frontend-to-Backend Connectivity** | ✅ `VITE_API_URL=/api` + `spa-proxy.conf` `/api/` proxy | ❌ | ❌ | ❌ | Static Vite build tested locally in Phase K, but web container not built/running and live browser-to-API HTTPS flow unverified |

---

## 4. Blocking Findings Summary

1. **Zero Production Deployment on Host:** All Phase K infrastructure work exists solely as source files and templates. No production images, containers, networks, or volumes have been built or started.
2. **Missing `.env.production`:** Production Compose cannot start (`env_file: .env.production` is required by `api` and `migrate` services).
3. **No TLS Termination or Reverse Proxy:** Host Nginx and TLS certificates do not exist; HTTPS enforcement and `Strict` + `Secure` cookie transport over TLS have not been exercised.
4. **Database Unpopulated for Operational Pilot:** Active `tala_erp` DB contains structural seed rows only (`0` users, `0` products, `0` operational records).

---

## 5. Verdict

**DEPLOYMENT EVIDENCE VERDICT: NO-GO**

Phase K deliverables ([`docker-compose.prod.yml`](../docker-compose.prod.yml), [`infra/Dockerfile.api`](../infra/Dockerfile.api), [`infra/Dockerfile.web`](../infra/Dockerfile.web), [`infra/nginx/`](../infra/nginx/)) are **configured**, **not deployed**, **not running**, and **not verified** in a live production or staging runtime.

