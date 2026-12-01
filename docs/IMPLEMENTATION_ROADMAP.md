# TALA ERP — Implementation Roadmap

- **Phase A (Completed)**: Repository audit, monorepo architecture, database design, and roadmap.
- **Phase B (Current)**: Monorepo workspace migration (`apps/web`, `apps/api`, `packages/shared-types`, `packages/shared-validation`), complete `prisma/schema.prisma`, `prisma/seed.ts`, `.env.example`, and `docker-compose.yml`.
- **Phase C**: Authentication (Argon2/bcrypt, JWT access + refresh rotation, session revocation) & RBAC guards.
- **Phase D**: Products, Categories, Brands, Variants, Barcodes, Inventory Balances, and Stock Adjustments APIs.
- **Phase E**: Suppliers, Purchase Orders, Partial Goods Receipts (MWAC), Purchase Invoices, and Supplier Payments.
- **Phase F**: POS Checkout (atomic transaction, idempotency key, row locking) & Sales Invoices APIs.
- **Phase G**: Sales Returns (with disposition: Resellable/Damaged/Quarantined) & Cash Register / Shift Management.
- **Phase H**: Expenses, Revenue Recognition, Financial Summaries, and P&L / Inventory / Sales Reports.
- **Phase I**: Frontend API client, Auth context, token refresh, and module-by-module integration in `apps/web`.
- **Phase J**: Jest + Supertest integration tests, Playwright E2E acceptance suite, and production hardening.

