# TALA ERP — Controlled Pilot Deployment Report

**Date:** 2026-11-26  
**Environment:** Local Docker Production Compose (`name: tala-erp-prod`, `https://localhost:8443`)  
**Release Tag:** `1.0.0` (`APP_VERSION=1.0.0`)  
**Final Pilot Gate Verdict:** **`NO-GO`** *(Local pilot stack is deployed, isolated, TLS-enabled, bootstrapped, and initialized with `0%` tax and `ar` default; real-store pilot remains blocked pending off-site backup destination, live failure webhook, Chrome/manual UI pilot execution, and host CA-trusted domain TLS.)*

---

## 1. Step 1 — Production Environment & Deployment Evidence

### 1.1 Environment & Secrets Configuration (`.env.production`)
Created `.env.production` (`chmod 600`, added to [`.gitignore`](../.gitignore) and excluded in [`.dockerignore`](../.dockerignore)):
- `NODE_ENV=production`, `APP_VERSION=1.0.0`, `ENABLE_SWAGGER=false`, `LOG_HTTP_ACCESS=true`
- `CORS_ORIGIN=https://localhost:8443`, `COOKIE_SAMESITE=strict`
- `DATABASE_URL` targeting internal Docker hostname `postgres:5432` with `?connection_limit=20&pool_timeout=10`
- Cryptographic random values generated via Node `crypto.randomBytes`: `POSTGRES_PASSWORD`, `JWT_ACCESS_SECRET` (64 hex), `JWT_REFRESH_SECRET` (64 hex), `BACKUP_ENCRYPTION_KEY` (48 hex)
- Retail defaults: `DEFAULT_CURRENCY=EGP`, `DEFAULT_LANGUAGE=ar`, `DEFAULT_VAT_RATE=0`
- `BACKUP_OFFSITE_CMD=` (empty — no external storage target provided), `ALERT_WEBHOOK_URL=` (empty — no external team webhook provided)

### 1.2 Build & Infrastructure Fixes Discovered During Real Deployment
Three real production packaging defects were uncovered and fixed while building/starting [`docker-compose.prod.yml`](../docker-compose.prod.yml):
1. [`infra/Dockerfile.api`](../infra/Dockerfile.api) & [`infra/Dockerfile.web`](../infra/Dockerfile.web): Removed nonexistent root `tsconfig.json` from `COPY`, and added `COPY scripts ./scripts` to API `builder` (`migrate`) stage.
2. [`infra/Dockerfile.api`](../infra/Dockerfile.api): Added `RUN apk add --no-cache openssl` to both `builder` and `runner` stages (`node:24-alpine`), resolving Prisma engine startup failure (`SyntaxError: Unexpected token 'E'`).
3. [`docker-compose.prod.yml`](../docker-compose.prod.yml): Added top-level `name: tala-erp-prod` to isolate production containers/volumes/networks from dev `docker-compose.yml`, replaced `web`'s plain HTTP `127.0.0.1:8080` host binding with internal `expose: ['8080']`, and added `proxy` (`tala-erp-proxy-prod`, `nginx:1.27-alpine`, [`infra/nginx/pilot-tls.conf`](../infra/nginx/pilot-tls.conf)) on `127.0.0.1:8443->443/tcp`.
4. [`apps/api/src/reports/bi-inventory-purchasing.service.ts`](../apps/api/src/reports/bi-inventory-purchasing.service.ts#L159): Added `, "variantId" ASC` tie-breaker in inventory report `ORDER BY` after catching non-deterministic page overlap under parallel requests in PostgreSQL E2E tests.

### 1.3 Live Container & Security Verification (`docker-compose.prod.yml`)

| Container | Image | Status | Network Isolation & Ports | Verification |
|---|---|---|---|---|
| `tala-erp-postgres-prod` | `postgres:16-alpine` | `Up (healthy)` | `tala-erp-prod_tala_internal` (`internal=true`); `5432/tcp` internal only, **0 host ports** | ✅ Isolated |
| `tala-erp-api-prod` | `tala-erp-api:1.0.0` | `Up (healthy)` | `tala_internal` + `tala_edge`; `4000/tcp` internal only; `read_only: true`, `no-new-privileges` | ✅ Healthy (`1.0.0`) |
| `tala-erp-web-prod` | `tala-erp-web:1.0.0` | `Up (healthy)` | `tala_edge`; `80/8080/tcp` internal only behind TLS proxy | ✅ Healthy |
| `tala-erp-proxy-prod` | `nginx:1.27-alpine` | `Up (healthy)` | `tala_edge`; `127.0.0.1:8443->443/tcp` | ✅ HTTPS Active |

Verified over HTTPS (`--cacert infra/nginx/certs/localhost.crt`, OpenSSL X.509 cert `SHA256 Fingerprint=1E:E3:19:9D:FC:F4:9E:2A:55:53:9C:07:8D:80:5A:BB:4E:32:41:6D:16:57:D9:98:97:12:AF:EE:73:D2:71:EB`):
- `curl -sI --cacert infra/nginx/certs/localhost.crt https://localhost:8443/`: `HTTP/1.1 200 OK`, `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`.
- `./scripts/smoke-test.sh` (`EXPECT_SWAGGER_DISABLED=true`): `SMOKE_TEST_OK` (`/api/v1/health` `ok`, `/api/v1/health/db` `up`, `/api/docs` `404`, unauthenticated `/api/v1/auth/me` `401`).
- Cookie & CORS enforcement: `POST /api/v1/auth/login` over `https://localhost:8443` issued `HttpOnly; Secure; SameSite=Strict` cookie; `Origin: https://evil.example` received `0` `Access-Control-Allow-Origin` headers.

---

## 2. Step 2 — One-Time `SUPER_ADMIN` CLI Bootstrap

- **Implemented:** [`scripts/bootstrap-admin.ts`](../scripts/bootstrap-admin.ts), [`apps/api/src/auth/bootstrap-admin.helper.ts`](../apps/api/src/auth/bootstrap-admin.helper.ts), npm script `bootstrap:admin` in [`package.json`](../package.json).
- **Security Controls:**
  - Rejects CLI `--password` argument; accepts interactive hidden TTY prompt (with confirmation) or `--password-stdin`.
  - Zero default password; enforces `PASSWORD_POLICY_REGEX` (8–128 chars with upper, lower, number, symbol).
  - Hashes with Argon2id (`memoryCost=65536, timeCost=3, parallelism=1`).
  - Runs inside `Serializable` transaction; fails safely if any `SUPER_ADMIN` already exists in the target store.
- **Verified Live Inside `migrate` Container (`tala_internal`):**
  1. Initial bootstrap created `pilot-owner@tala.store` (`userId=d985d443-294b-4871-b29f-65e7e999dccb`) on `CAI-01`, logging `AuditLog` `SUPER_ADMIN_BOOTSTRAPPED` (`ipAddress='cli-localhost'`).
  2. Immediate second bootstrap attempt failed safely (`exit 1`: `Bootstrap refused: store "CAI-01" already has an initialized SUPER_ADMIN`).
- **Unit Test Coverage:** [`apps/api/src/auth/bootstrap-admin.spec.ts`](../apps/api/src/auth/bootstrap-admin.spec.ts) (`2/2` passed).

---

## 3. Step 3 — Store Initialization (Zero Fictional Data)

Executed over HTTPS (`https://localhost:8443`) using the bootstrapped `SUPER_ADMIN` session (confirmed store owner default `0%` tax decision):
- **Initial Store Inspection (`GET /api/v1/settings`):** Confirmed fresh `CAI-01` seeded with `defaultLanguage: "ar"`, `defaultCurrency: "EGP"`, `defaultTaxRate: 0`, `taxEnabled: false`, `taxNumber: null`, `allowNegativeStock: false`.
- **Store Branding & Settings Saved (`PATCH /api/v1/settings`):** Updated `storeName: "TALA Accessories"`, `storeNameAr: "تالا للإكسسوارات"`, `defaultLanguage: "ar"`, `taxEnabled: false`, `defaultTaxRate: 0`, `allowNegativeStock: false` (`AuditLog` `SETTINGS_UPDATED` recorded).
- **Payment Methods Active in PostgreSQL:** `CASH`, `CARD`, `APPLE_PAY`, `BANK_TRANSFER`.
- **Initial Product Categories (`GET /api/v1/categories`):** `11` categories active (`BAGS`, `BELTS`, `BRACELETS`, `EARRINGS`, `HAIR_ACCESSORIES`, `MENS_ACCESSORIES`, `NECKLACES`, `RINGS`, `SUNGLASSES`, `WALLETS`, `WATCHES`).
- **Clean Store State Verified in PostgreSQL (`tala-erp-postgres-prod`):** `users = 1`, `products = 0`, `inventory_balances = 0`, `sales_invoices = 0`. Zero fictional products or balances created.

---

## 4. Step 4 — Backup Scheduling, Alert Testing & Restore Drill

- **Script Fixes Applied:** Updated [`scripts/backup-postgres.sh`](../scripts/backup-postgres.sh) and [`scripts/restore-postgres.sh`](../scripts/restore-postgres.sh) to record basename-only `.sha256` manifests (enabling restore verification from arbitrary temp directories). Added [`scripts/run-scheduled-backup.sh`](../scripts/run-scheduled-backup.sh).
- **Local Schedule Configured (`crontab -l`):**
  `0 2 * * * "/Users/mahmoudelgendi/tala erp system /scripts/run-scheduled-backup.sh" >> "/Users/mahmoudelgendi/tala erp system /backups/pilot/cron.log" 2>&1`
- **Live Backup + Portable Isolated Restore Verified (`tala-erp-postgres-prod`):**
  - Executed `run-scheduled-backup.sh`: produced `backups/pilot/tala_erp_20261126T080233Z.dump.enc` (`164,512` bytes, AES-256-CBC + PBKDF2) + `.sha256` manifest (`offsite=local_only`).
  - Copied archive + `.sha256` to `/tmp/tala_offdir_restore_test_*` and ran `restore-postgres.sh --verify-isolated`: `RESTORE_VERIFICATION_OK` (`migrations=4`, `stores=1`, `roles=7`, `permissions=140`).
- **Failure Alert Trap Verified Locally:** Simulated failed container backup with an ephemeral loopback HTTP listener (`ALERT_WEBHOOK_URL=http://127.0.0.1:<port>/alert`): `backup-postgres.sh` exited `1` and dispatched JSON `{"event":"BACKUP_FAILED","service":"tala-erp-postgres","timestamp":"20261126T080235Z","exitCode":1}`.
- **Remaining Operational Blockers:** `BACKUP_OFFSITE_CMD` and live external `ALERT_WEBHOOK_URL` remain unconfigured (`offsite=local_only`); off-site cloud/remote backup replication and live alerting are **BLOCKED**.

---

## 5. Step 5 & Step 6 Summary + Final Pilot Verdict

- **Step 5 (Chrome DevTools Interactive Browser Verification):** **BLOCKED** — `chrome_devtools` MCP returned `DevToolsActivePort ENOENT` (`chrome://inspect/#remote-debugging` not active on host).
- **Step 6 (30 Manual Pilot Scenarios):** **`3` Executed & Passed** (`TC-OPS-01`, `TC-OPS-02`, `TC-OPS-03`), **`0` Failed**, **`27` Blocked** (see [`docs/TALA_PILOT_EXECUTION_RESULTS.md`](./TALA_PILOT_EXECUTION_RESULTS.md)).
- **Final Automated Regressions (After All Edits):** `prisma:validate` Passed; `@tala/api` build Passed; `@tala/web` `tsc --noEmit` & Vite build Passed; API unit tests **`10/10` suites (`66/66` tests)** Passed; PostgreSQL 16 integration tests **`6/6` suites (`41/41` tests)** Passed.

# **FINAL VERDICT: `NO-GO`** *(for Real-Store Production Cutover)*

Do **not** open live retail customer registers yet until the remaining external prerequisites are completed and signed off:
1. Enable Chrome DevTools (`chrome://inspect/#remote-debugging`) or execute all **27** manual browser pilot scenarios (including Step 5 product/POS/return/print-preview flows on a staging/pre-live pass, then reset/clean test transactions before go-live).
2. Provision real off-site backup replication (`BACKUP_OFFSITE_CMD`), live monitoring webhook (`ALERT_WEBHOOK_URL`), and run one restore drill from an off-site copy.
3. For target real-store host deployment, replace self-signed `localhost` TLS certificate with CA-trusted TLS (`Let's Encrypt`) on the store domain and complete operator `SUPER_ADMIN` credential handoff via interactive TTY `npm run bootstrap:admin`.

