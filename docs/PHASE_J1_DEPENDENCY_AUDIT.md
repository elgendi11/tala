# TALA ERP — Phase J.1 Dependency Audit & NestJS Upgrade Strategy

**Date**: 2026-11-26  
**Runtime**: Node.js `v24.15.0` | npm `11.12.1`  
**Workspaces Audited**:
- Root: [`package.json`](../package.json) (`@prisma/client@^5.22.0`, `prisma@^5.22.0`, `typescript@5.9.3`)
- Backend API: [`apps/api/package.json`](../apps/api/package.json) (`@tala/api@1.0.0`, NestJS `10.4.22`)
- Frontend SPA: [`apps/web/package.json`](../apps/web/package.json) (`@tala/web@1.0.0`, React `19.3.1`, Vite `6.4.6`)
- Shared Packages: [`packages/shared-types/package.json`](../packages/shared-types/package.json), [`packages/shared-validation/package.json`](../packages/shared-validation/package.json) (zero external dependencies)

---

## 1. Baseline Pre-Upgrade Audit Summary

- **`npm audit --omit=dev` (Production)**: **11 vulnerabilities (`0 critical, 7 high, 4 moderate`)** across `188` production dependencies.
- **`npm audit` (All Workspaces incl. Dev)**: **12 vulnerabilities (`0 critical, 7 high, 5 moderate`)** across `591` total packages (all inside `@tala/api`; **`@tala/web` has `0` production or dev advisories**).

### Complete Advisory Inventory & Dependency Chains

| Package | Installed | Scope | Severity | Exact Advisories (GHSA) & Vulnerable Range | Dependency Path from `@tala/api` | Patched Version / Upstream Fix |
|---|---|---|---|---|---|---|
| **`@nestjs/core`** | `10.4.22` | Direct (Prod) | **Moderate** | `GHSA-36xv-jgw5-4q75` (`<=11.1.17`) — Output neutralization / injection; cascades `@nestjs/platform-express` | Direct in `@tala/api` | `@nestjs/core >= 11.1.18` (latest **`12.6.2`**) |
| **`@nestjs/platform-express`** | `10.4.22` | Direct (Prod) | **High** | Cascades `@nestjs/core`, `body-parser`, `multer` | Direct in `@tala/api` | `@nestjs/platform-express@12.6.2` |
| **`@nestjs/swagger`** | `7.4.2` | Direct (Prod) | **High** | Cascades `@nestjs/core`, `js-yaml`, `lodash` | Direct in `@tala/api` | `@nestjs/swagger@12.1.2` |
| **`@nestjs/config`** | `3.3.0` | Direct (Prod) | **High** | Cascades `lodash` | Direct in `@tala/api` | `@nestjs/config@12.1.1` |
| **`@nestjs/common`** | `10.4.22` | Direct (Prod) | **Moderate** | Cascades `file-type` | Direct in `@tala/api` | `@nestjs/common@12.6.2` |
| **`body-parser`** | `1.20.4` | Transitive (Prod) | **High** | `GHSA-v422-hmwv-36x6` (low, `<1.20.6`: invalid limit disables size check); `GHSA-27r3-jxmh-p828` (**high**, `<1.20.9`: trailing bytes DoS after compressed body) | `@nestjs/platform-express` -> `body-parser@1.20.4` & `express@4.22.1` | `1.20.9` or `2.x` (`express@5.3.0` -> `body-parser@2.4.0`) |
| **`multer`** | `2.0.2` | Transitive (Prod) | **High** | `GHSA-xf7r-hgr6-v32p`, `GHSA-v52c-386h-88mc`, `GHSA-5528-5vmv-3xc2`, `GHSA-72gw-mp4g-v24j`, `GHSA-3p4h-7m6x-2hcm`, `GHSA-wc9g-mqfw-jrwm`, `GHSA-qvfw-j98x-7q72`, `GHSA-535w-7cp7-47q4`, `GHSA-q7qp-rjg7-q26m` (multipart cleanup/recursion/DoS, `<=2.4.0`) | `@nestjs/platform-express@10.4.22` -> `multer@2.0.2` *(Not exposed in routes: API has zero multipart endpoints)* | `multer >= 2.5.0` (bundled by `@nestjs/platform-express@11.2.12`/`12.6.2`) |
| **`js-yaml`** | `4.1.0` | Transitive (Prod) | **High** | `GHSA-mh29-5h37-fv8m`, `GHSA-h67p-54hq-rp68`, `GHSA-52cp-r559-cp3m`, `GHSA-5p4m-2wfm-xmqj`, `GHSA-2883-xcg3-v3hh` (YAML merge prototype pollution & quadratic CPU DoS, `4.0.0 - 4.3.1`) | `@nestjs/swagger@7.4.2` -> `js-yaml@4.1.0` *(Swagger disabled in `NODE_ENV=production`)* | `js-yaml >= 4.3.2` / `5.5.0` (`@nestjs/swagger@12.1.2`) |
| **`lodash`** | `4.17.21` | Transitive (Prod) | **High** | `GHSA-r5fr-rjxr-66jc` (**high**, `<=4.17.23`: `_.template` code injection); `GHSA-xxjr-mmjv-4gpg` (moderate, `<=4.17.22`: `_.unset`/`_.omit`/`_.pullAt` prototype pollution) | `@nestjs/config@3.3.0` & `@nestjs/swagger@7.4.2` -> `lodash@4.17.21` | `lodash >= 4.18.1`, or **removed** in `@nestjs/config@12.1.1` & `@nestjs/swagger@12.1.2` (`es-toolkit`) |
| **`file-type`** | `20.4.1` | Transitive (Prod) | **Moderate** | `GHSA-5v7r-6r5c-r473` (`>=13.0.0 <21.3.1`: ASF infinite loop DoS); `GHSA-j47w-4g3g-c36v` (`>=20.0.0 <=21.3.1`: ZIP decompression bomb DoS) | `@nestjs/common@10.4.22` -> `file-type@20.4.1` | `file-type >= 21.3.2` (`@nestjs/common@12.6.2` -> `22.3.0`) |
| **`qs`** | `6.14.3` | Transitive (Prod) | **Moderate** | `GHSA-q8mj-m7cp-5q26`, `GHSA-x5fp-wj9c-mxmx`, `GHSA-4mjr-xmp4-gh2g`, `GHSA-6pq8-jhm2-2vcw` (`2.2.5 - 6.16.0`: `qs.stringify` & parser DoS / array-limit bypass) | `express@4.22.1` & `body-parser@1.20.4` -> `qs@6.14.3` *(dev `supertest` already uses `qs@6.17.1`)* | `qs >= 6.16.1` / `6.17.1` (`express@5.3.0` + `body-parser@2.4.0`) |
| **`@nestjs/testing`** | `10.4.22` | Direct (Dev) | **Moderate** | Cascades `@nestjs/core` & `@nestjs/platform-express` | `devDependencies` in `@tala/api` | `@nestjs/testing@12.6.2` |

---

## 2. Upgrade Path Evaluation (v10 vs. v11 vs. v12)

1. **Why NestJS v10 Patching Is Insufficient**:
   - Upstream v10 lines are already at their final published versions (`@nestjs/core@10.4.22`, `@nestjs/platform-express@10.4.22`, `@nestjs/config@3.3.0`, `@nestjs/swagger@7.4.2`).
   - `npm audit fix` (without `--force`) makes zero changes because no v10 updates resolve `GHSA-36xv-jgw5-4q75` (`@nestjs/core <= 11.1.17`) or the pinned `multer@2.0.2` / `body-parser@1.20.4` / `lodash@4.17.21` / `js-yaml@4.1.0` dependencies.
2. **Why NestJS v11 Does Not Avoid Breaking Changes vs. NestJS v12**:
   - NestJS v11 (`@nestjs/*@11.2.12`) **already jumps Express from v4 to v5** (`express@5.2.1` + `path-to-regexp@8.4.2`), while `@nestjs/config@4.0.4` and `@nestjs/swagger@11.4.8` still retain `lodash` instead of removing it.
   - **NestJS v12 (`12.6.2`)** is the current active `latest` release track, officially supports Node `>= 20` / `^20.19.0 || >=22.12.0` (verified host runtime: Node `v24.15.0`), replaces `lodash` with `es-toolkit@1.53.1` across `@nestjs/config@12.1.1` & `@nestjs/swagger@12.1.2`, pairs with `express@5.3.0` (`body-parser@2.4.0`, `qs@6.17.1`), `multer@2.5.0`, `js-yaml@5.5.0`, `file-type@22.3.0`, and matches the peer ranges of already-installed `@nestjs/throttler@6.8.0` (`^12.0.0`).

---

## 3. Compatibility & Breaking-Change Pre-Check (`@tala/api`)

Audited all controllers, modules, middleware, DTOs, guards, and tests in `apps/api/src/`:
- **Express v5 / `path-to-regexp` v8 Routing**: Audited every `@Controller`, `@Get`, `@Post`, `@Patch`, `@Delete` route decorator across all modules — **zero** wildcard (`*`), optional (`?`), regex, or `MiddlewareConsumer.forRoutes('*')` syntax exists. Every route uses static segments or named parameters (`:id`, `:imageId`, `:variantId`).
- **Express v5 Query Parsing**: Audited every `@Query()` DTO across all controllers (`ListCustomersQueryDto`, `ListProductsQueryDto`, `ListInvoicesQueryDto`, `BiFilterQueryDto`, etc.) — all query parameters are flat scalar values (`string`, `number`, `boolean`, `enum`); zero nested bracketed `?filter[a]=b` objects are expected.
- **TypeScript Express Types**: `@types/express` in `apps/api/package.json` (`^4.17.21`) must be upgraded alongside Express 5 to `^5.0.6` so `Request` / `Response` signatures align accurately with `express@5.3.0`.
- **Passport / JWT / Prisma / Validation / Testing**:
  - `@nestjs/jwt@12.0.5` (`jsonwebtoken@9.0.3`, peer `@nestjs/common ^12.0.0`) & `@nestjs/passport@12.0.2` (`passport ^0.7.0`, peer `@nestjs/common ^12.0.0`) preserve exact Passport/JWT behavior (`passport@0.7.0` already installed).
  - `@nestjs/throttler@6.8.0` already supports `@nestjs/core ^12.0.0` & Node `>= 24`.
  - `@nestjs/swagger@12.1.2` optional peers (`typescript`, `@fastify/static`, `class-validator`, `class-transformer`) are properly flagged optional; `@nestjs/mapped-types` is unused (`NONE` found in source).
  - `@prisma/client@5.22.0`, `class-validator@0.14.4`, `class-transformer@0.5.1`, `argon2@0.41.1`, `helmet@8.3.0`, `cookie-parser@1.4.7`, `jest@29.7.0`, `ts-jest@29.4.15`, `supertest@7.3.2` are compatible cleanly without `--force` or `--legacy-peer-deps`.

---

## 4. Controlled Migration Plan & Baseline Metrics

### Pre-Upgrade Verified Baseline (Before Any `package.json` Changes)
- `npm run prisma:validate`: **Passed** (`prisma/schema.prisma` valid)
- `npm --workspace=@tala/api run build` & `npm run typecheck:web && npm run build:web`: **Passed** (`1615` modules built cleanly, zero `.map` files)
- `npm --workspace=@tala/api test`: **8 suites, 62 tests passed, 0 failed** (`12.933 s`)
- `npm --workspace=@tala/api run test:pg`: **5 suites, 38 tests passed, 0 failed** (`23.78 s`, real PostgreSQL 16 concurrency & RBAC/isolation verified)
- Backup & isolated restore check (`scripts/backup-postgres.sh` + `scripts/restore-postgres.sh --verify-isolated`): **Passed** (`migrations=3, stores=1, roles=7, permissions=140`)

### Incremental Execution Steps
1. Update NestJS framework & companion dependencies in [`apps/api/package.json`](../apps/api/package.json):
   - `@nestjs/common@^12.6.2`, `@nestjs/core@^12.6.2`, `@nestjs/platform-express@^12.6.2`
   - `@nestjs/config@^12.1.1`, `@nestjs/swagger@^12.1.2`
   - `@nestjs/jwt@^12.0.5`, `@nestjs/passport@^12.0.2`
   - `@nestjs/testing@^12.6.2`, `@types/express@^5.0.6` (`devDependencies`)
2. Run standard `npm install` (strict peer dependency resolution; **no `--force`, no `--legacy-peer-deps`**).
3. Inspect TypeScript compilation (`@tala/api` build + `@tala/web` typecheck/build) and fix any Express 5 / NestJS 12 API/type incompatibilities cleanly.
4. Execute full regression verification (unit, auth/refresh, RBAC/isolation, real PostgreSQL integration + POS concurrency, backup/restore) and re-audit `npm audit --omit=dev` & `npm audit`.

