# TALA ERP — Backend Architecture (Phase A)

## 1. Monorepo Layout
```text
/apps
  /web              # Existing React 19 + Vite + TypeScript Liquid Glass ERP
  /api              # NestJS REST API + Swagger + Prisma
  /desktop          # Future Electron/Tauri wrapper (planned)
/packages
  /shared-types     # Shared TypeScript interfaces, enums, DTO contracts
  /shared-validation# Shared validation constants and financial precision helpers
/prisma
  schema.prisma     # Normalized PostgreSQL 16 schema
  migrations/       # Prisma SQL migrations
  seed.ts           # Deterministic RBAC, Store, and Catalog seed
/docs
  PROJECT_AUDIT.md
  BACKEND_ARCHITECTURE.md
  DATABASE_DESIGN.md
  IMPLEMENTATION_ROADMAP.md
```

## 2. NestJS Modular Architecture (`/apps/api`)
- **Global Infrastructure**:
  - `ConfigModule` (validated environment variables)
  - `PrismaModule` (PostgreSQL connection pool + `$transaction` helper)
  - `ThrottlerModule` (rate limiting on `/auth` and `/pos`)
  - `Helmet` + strict `CORS` + `ValidationPipe({ whitelist: true, transform: true })`
  - Swagger OpenAPI at `/api/docs` with URI versioning `/api/v1/...`
- **Security & RBAC**:
  - `JwtAuthGuard` (access token) + `RefreshToken` rotation stored hashed in DB (`RefreshTokens`)
  - `PermissionsGuard` checking `@RequirePermissions('module:action')` against `UserRoles -> RolePermissions -> Permissions`
  - `AuditInterceptor` / `AuditService` writing immutable `AuditLogs` on all mutations
- **Transactional Engines**:
  - **POS Checkout**: `prisma.$transaction` with idempotency key check, `SELECT ... FOR UPDATE` row-level locking on `InventoryBalances`, Moving Weighted Average Cost snapshot on `SalesInvoiceItems`, `CashMovements` for physical cash only, and `AuditLogs`.
  - **Purchase Receiving**: Supports partial receipts via `GoodsReceipts` & `GoodsReceiptItems`, updates `InventoryBalances` using MWAC, and updates `PurchaseOrders` status (`PARTIALLY_RECEIVED` / `RECEIVED`).
  - **Sales Returns**: Validates `returnedQty <= soldQty - previouslyReturnedQty`, calculates refund from original invoice item price, and updates `InventoryBalances` only when disposition is `RESELLABLE`.

