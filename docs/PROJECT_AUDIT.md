# TALA ERP — Project Audit (Phase A)

**Date**: 2026-11-25  
**Scope**: Complete inspection of the existing TALA Luxury Liquid Glass ERP frontend (`react@19`, `vite@6`, `typescript@5.6`, `lucide-react`).

## 1. Existing Structure & Configuration
- **Frontend Stack**: React 19 SPA with Vite 6 and strict TypeScript (`strict: true`, `noUnusedLocals: true`).
- **Design System**: Ultra-Luxury Black (`#08090B`) & Champagne Gold (`#D4AF70`) Liquid Glass tokens in `src/styles/tokens.css` and `src/styles/global.css`.
- **Localization & Currency**: Arabic (`ar`, `RTL`, `IBM Plex Sans Arabic`) default, English (`en`, `LTR`, `Inter`) toggle, `EGP` default currency with 2-decimal `roundMoney()` precision, and 14% configurable VAT.

## 2. Modules & Business Workflows Audited
| Module | Current State | Gaps for Production ERP |
| :--- | :--- | :--- |
| `DashboardModule` | Computes KPIs from in-memory `transactions`, `products`, `expenses` | Historical chart series (`MONTHLY_CHART_DATA`) is static; needs live DB aggregation |
| `PosModule` | Cart, barcode/SKU search, keyboard shortcuts, shift drawer, invoice preview | No idempotency key, no server-side stock lock, no persistent shift ID |
| `ProductsModule` | Create/Edit/Delete with SKU & barcode uniqueness in local array | Missing multi-variant pricing/barcodes table, product images, and tax config per product |
| `InventoryModule` | Stock level view and manual stock adjustment | Missing Moving Weighted Average Cost (MWAC), movement ledger, and stock counts |
| `CustomersModule` | VIP/Gold/Silver registry, visits, lifetime spend | Missing credit balance tracking and server-side customer statement |
| `SuppliersModule` | Static supplier list (`INITIAL_SUPPLIERS`) | Missing CRUD, supplier balance ledger, and payment recording |
| `PurchasesModule` | Create PO and full Receive PO | Missing partial receiving (`GoodsReceipt`), purchase invoices, and purchase returns |
| `ExpensesModule` | Create expense in memory | Missing `ExpenseCategories`, approval workflow, and cash movement linkage |
| `RevenueModule` | Transaction list + full sales return | Missing partial item returns and disposition selection (`Resellable`, `Damaged`, `Quarantined`) |
| `ReportsModule` | Dynamic P&L summary in memory | Missing real PDF/CSV export generation and date-range DB queries |
| `UsersModule` | Role/permission badges in memory | Missing authentication, Argon2/bcrypt hashing, JWT refresh rotation, and RBAC guards |
| `SettingsModule` | In-memory store name, tax ID, VAT %, theme, language | Missing persisted `Store` and `StoreSettings` records |

## 3. Financial & Validation Findings
- Floating-point JS arithmetic (`number`) is currently mitigated by `roundMoney()`, which is insufficient for persistent accounting; backend must use PostgreSQL `DECIMAL(14, 2)` / `DECIMAL(14, 4)` and decimal-safe arithmetic.
- No server-side concurrency control exists to prevent negative stock during simultaneous POS checkouts.
- No `AuditLog` persistence exists for sensitive operations (returns, stock adjustments, discount overrides, shift closures).

