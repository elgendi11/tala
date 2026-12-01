# TALA ERP — Phase K: Retail Boutique Pilot Test Plan

**Version:** 1.0.0  
**Last Updated:** 2026-11-26  
**Target Domain:** TALA Flagship Boutique (`CAI-01`, Zamalek Cairo — EGP, 14% VAT, Arabic RTL / English LTR)  
**Tester:** ___________________________  
**Test Date:** ___________________________  
**Environment URL:** ___________________________

---

> [!NOTE]
> Execute every test case manually on the deployed pilot environment after running `scripts/smoke-test.sh`. All flows reference actual implemented UI screens and backend rules verified in Phases C–K.

---

## Legend

| Result | Definition |
|---|---|
| **PASS** | Actual behavior matches expected result cleanly |
| **FAIL** | Deviation, error, or calculation mismatch (log request ID & screenshot) |
| **SKIP** | Not applicable to pilot store configuration (document reason) |

---

## 1. Authentication, Lockout, Language & RBAC

### TC-AUTH-01: Valid Login & Profile Load
- **Pre-condition:** Deployed system reachable over HTTPS; `SUPER_ADMIN` / `OWNER` account active.
- **Action:** Navigate to login screen, submit valid email and password.
- **Expected:** Dashboard opens, authenticated user details load via `/api/v1/auth/me`, refresh cookie set (`HttpOnly`, `Secure`), zero sensitive tokens displayed in UI.
- **Result:** ☐ PASS ☐ FAIL

### TC-AUTH-02: Brute-Force Login Lockout
- **Pre-condition:** Logged out; valid user email exists.
- **Action:** Submit wrong password **5** consecutive times for the same email.
- **Expected:** Failed attempts 1–4 return `401 Unauthorized`; the **5th** consecutive failure triggers `429 Too Many Requests` (`Too many failed login attempts. Account temporarily locked.`) for 15 minutes (in-memory per API instance) and writes `AUTH_ACCOUNT_LOCKED` audit record.
- **Result:** ☐ PASS ☐ FAIL

### TC-AUTH-03: CASHIER Role Enforcement
- **Pre-condition:** Logged in as a `CASHIER` user (with `pos:view`, `pos:create`, `cash_shifts:*`, without admin permissions).
- **Action:** Attempt to access Users, Financial Reports, or Settings modules, and call `GET /api/v1/users` directly.
- **Expected:** UI hides or shows Unauthorized Access state cleanly; direct API request returns HTTP `403 Forbidden` and logs `RBAC_DENIED` JSON event with `requestId`.
- **Result:** ☐ PASS ☐ FAIL

### TC-AUTH-04: Silent Refresh Token Rotation & Logout
- **Pre-condition:** Logged in; active session cookie present.
- **Action:** Trigger `/api/v1/auth/refresh` (or wait past 15m access expiry) then click Logout.
- **Expected:** Session silently rotates refresh token cleanly (`200 OK`); after Logout, reusing the old refresh cookie fails with `401` and revokes token family.
- **Result:** ☐ PASS ☐ FAIL

### TC-AUTH-05: Arabic RTL & English LTR Switch
- **Pre-condition:** Logged in.
- **Action:** Switch UI language between `العربية (RTL)` and `English (LTR)` via TopNav or Settings.
- **Expected:** Document direction flips cleanly (`rtl` vs `ltr`), labels and currency formats (`EGP` / `ج.م`) render without broken tables or overlapping controls.
- **Result:** ☐ PASS ☐ FAIL

---

## 2. Products, Catalog & Inventory Engine

### TC-INV-01: Create Luxury Product & Variants
- **Pre-condition:** Logged in with `products:create` permission.
- **Action:** Open **Products** module → create a product (e.g., *Zamalek Gold Bracelet* / *سوار الزمالك الذهبي*, Category `BRACELETS`, `isTaxable=true`, `taxRate=0.14`, selling price `4500 EGP`) and add variant(s) with unique SKU & barcode.
- **Expected:** Product and variants persist; appear in Products list and become searchable in POS once stocked or active.
- **Result:** ☐ PASS ☐ FAIL

### TC-INV-02: Fast POS Barcode / SKU Search
- **Pre-condition:** Product variant with known barcode/SKU exists.
- **Action:** In **POS** search bar, scan/type the barcode and then clear and search by Arabic name.
- **Expected:** Matching variant resolves accurately with live `availableQty`, price, and configured tax rate.
- **Result:** ☐ PASS ☐ FAIL

### TC-INV-03: Opening Stock & Stock Adjustment
- **Pre-condition:** Variant exists with `0` quantity (`inventory:create` / `inventory:edit`).
- **Action:** In **Inventory** module, record opening/received stock (+10 units at unit cost `2000 EGP`), then adjust quantity by `-2` (damaged item) with a reason note.
- **Expected:** Balance moves `0 → 10 → 8`; `InventoryMovement` ledger records immutable audit trail and MWAC cost updates accurately.
- **Result:** ☐ PASS ☐ FAIL

### TC-INV-04: Insufficient Stock Prevention
- **Pre-condition:** Variant has `8` units on hand and `allowNegativeStock = false`.
- **Action:** Attempt POS checkout of quantity `10`.
- **Expected:** Transaction rejected (`400 Bad Request` insufficient stock); zero partial inventory or invoice records committed; `POS_CHECKOUT_FAILED` logged cleanly.
- **Result:** ☐ PASS ☐ FAIL

---

## 3. POS Cash Shifts & Checkout Engine

### TC-POS-01: Open Cash Register Shift
- **Pre-condition:** Logged in as cashier; no shift currently open on `Main Boutique Register #1`.
- **Action:** In **POS** module, open Cash Shift modal, enter opening cash float (e.g., `2000 EGP`), and confirm.
- **Expected:** Shift opens cleanly; expected physical cash starts at `2000 EGP`; POS checkout button unlocks. (Verify attempting checkout without an open shift is rejected with HTTP `400`).
- **Result:** ☐ PASS ☐ FAIL

### TC-POS-02: Full Cash Sale & Receipt Print
- **Pre-condition:** Open shift; variant in stock (qty ≥ 2).
- **Action:** Add 2 units to cart, select Walk-in or named VIP client, choose payment method **Cash (`CASH`)**, complete checkout. Click Print inside Invoice Preview Modal.
- **Expected:** Atomic commit creates immutable `SalesInvoice`, decrements inventory balance by 2, records `CashMovement` cash-in, updates `expectedCash`, opens print preview with store header, VAT #, SKU lines, subtotal, VAT (`14%`), and total in `EGP`.
- **Result:** ☐ PASS ☐ FAIL

### TC-POS-03: Card / Apple Pay Sale
- **Pre-condition:** Open shift.
- **Action:** Complete a checkout paying the full invoice total with **Card (`CARD`)** (and optionally test **`APPLE_PAY`**).
- **Expected:** Invoice created; inventory decremented; non-cash payment recorded (`isPhysicalCash = false`); shift physical `expectedCash` remains unchanged.
- **Result:** ☐ PASS ☐ FAIL

### TC-POS-04: Split Payment Validation (Cash + Card)
- **Pre-condition:** Open shift; cart total e.g. `1140 EGP` (1000 subtotal + 140 VAT).
- **Action:** Select **Split**, enter Cash = `640 EGP` and Card = `500 EGP`, submit checkout. Then test submitting a mismatched split (`500 + 500 = 1000 != 1140`).
- **Expected:** Exact split succeeds (`CashMovement` increases physical cash by `640 EGP` only); mismatched split is rejected atomically (`400 Bad Request`).
- **Result:** ☐ PASS ☐ FAIL

### TC-POS-05: Discount Threshold & Permission Check
- **Pre-condition:** Default `DiscountRule` permits max `10%` without `pos:approve_discount`.
- **Action:** As a cashier without `pos:approve_discount`, apply `5%` discount (succeeds), then attempt `20%` discount without supervisor approval.
- **Expected:** `5%` succeeds; `20%` is rejected with `403` / validation error unless supervisor discount approval is authorized.
- **Result:** ☐ PASS ☐ FAIL

### TC-POS-06: Configurable Tax Verification
- **Pre-condition:** One product has `isTaxable = true, taxRate = 0.14` and another has `isTaxable = false` (or custom rate).
- **Action:** Add both products to cart and complete sale.
- **Expected:** Line tax and invoice `taxTotal` reflect each product's DB configuration rather than a hardcoded global percentage.
- **Result:** ☐ PASS ☐ FAIL

### TC-POS-07: Named Client Selection
- **Pre-condition:** Client exists in **Customers** module.
- **Action:** Search and attach client in POS cart before checkout.
- **Expected:** Invoice links to selected `customerId`; customer profile / BI reports reflect the transaction.
- **Result:** ☐ PASS ☐ FAIL

### TC-POS-08: Duplicate Idempotency Key Protection
- **Pre-condition:** A valid checkout payload with `idempotencyKey = "pilot-idem-001"` succeeded once.
- **Action:** Replay the exact checkout API payload with the same `idempotencyKey`.
- **Expected:** Backend rejects duplicate with HTTP `409 Conflict` (`Duplicate checkout request (idempotencyKey already used)`); no second invoice, stock deduction, or cash movement is created.
- **Result:** ☐ PASS ☐ FAIL

### TC-POS-09: Cash Drop & Shift Close Reconciliation
- **Pre-condition:** Open shift has cash sales recorded.
- **Action:** Record an interim `Cash In` / `Cash Out` movement in Shift modal, then close shift entering actual counted drawer cash (first matching expected, or testing variance reason).
- **Expected:** Shift transitions to `CLOSED`, cash variance calculated accurately against `expectedCash`, and subsequent POS checkouts require opening a new shift.
- **Result:** ☐ PASS ☐ FAIL

---

## 4. Sales Returns & Refunds

### TC-RET-01: Partial Sales Return & Restock
- **Pre-condition:** Completed sales invoice exists with qty ≥ 2 (`sales_returns:create`).
- **Action:** Open **Revenue & Sales (`الإيرادات`)** module, locate the invoice, process a return of `1` unit with disposition `RESTOCK` and cash/payment refund.
- **Expected:** Return document persists (`SalesReturn`), stock increases by `1`, refund `CashMovement` / `FinancialMovement` reverses net impact cleanly, and net sales in BI reports reflect the deduction.
- **Result:** ☐ PASS ☐ FAIL

### TC-RET-02: Over-Return Prevention
- **Pre-condition:** Same invoice now has only 1 remaining returnable unit.
- **Action:** Attempt to return 2 additional units on the same invoice item.
- **Expected:** Rejected with HTTP `400 Bad Request` / `409 Conflict` preventing negative return balance or double refund.
- **Result:** ☐ PASS ☐ FAIL

---

## 5. Suppliers, Procurement & Payments

### TC-PUR-01: Supplier Creation & Lifecycle
- **Pre-condition:** Logged in with `suppliers:create`.
- **Action:** In **Suppliers** module, create supplier (Arabic + English name, contact person, phone, email, address, tax registration number, notes). Edit and verify statement view.
- **Expected:** Supplier persists and statement shows `0 EGP` invoiced / paid / balance.
- **Result:** ☐ PASS ☐ FAIL

### TC-PUR-02: Purchase Order → Approve → Goods Receipt (MWAC)
- **Pre-condition:** Supplier and product variant exist (`purchases:create`, `purchases:approve`, `purchases:receive`).
- **Action:** In **Purchases** module, create a PO for 10 units at `1500 EGP`, submit and approve PO, then record Goods Receipt (GRN) for all 10 units.
- **Expected:** PO status updates (`FULLY_RECEIVED`), inventory quantity increments by 10, MWAC unit cost recalculates weighted average, and inventory valuation report updates.
- **Result:** ☐ PASS ☐ FAIL

### TC-PUR-03: Purchase Invoice & Supplier Payment Reconciliation
- **Pre-condition:** Approved/received PO exists (`purchases:create`, `supplier_payments:create`).
- **Action:** Create purchase invoice against supplier/GRN and post a partial supplier payment (e.g., cash/bank transfer) via API/UI. Open Supplier Statement modal.
- **Expected:** `FinancialMovement` debits cash/bank account, supplier statement updates Total Invoiced, Total Paid, and Outstanding Balance accurately.
- **Result:** ☐ PASS ☐ FAIL

---

## 6. Expenses & Non-POS Revenues

### TC-EXP-01: Expense Workflow (Create → Submit → Approve → Pay)
- **Pre-condition:** Seeded expense category exists (e.g., *Luxury Packaging* / *Utilities & Maintenance*).
- **Action:** In **Expenses** module, create expense (`750 EGP`, reference no, payee), submit, approve, and pay via Cash or Bank method.
- **Expected:** Expense transitions `DRAFT → SUBMITTED → APPROVED → PAID`; cash/bank balance decreases by `750 EGP` and Today's Operating Expenses on Dashboard increments cleanly.
- **Result:** ☐ PASS ☐ FAIL

### TC-EXP-02: Non-POS Revenue Entry
- **Pre-condition:** Seeded revenue category exists (e.g., *Watch Repair & Service*).
- **Action:** In **Revenue** module, record non-POS service revenue (`350 EGP`) and approve.
- **Expected:** Revenue entry persists cleanly and is distinguishable from POS product sales in Financial Reports.
- **Result:** ☐ PASS ☐ FAIL

---

## 7. BI Reports & Executive Control Center

### TC-REP-01: Reports Module Tabs & Export
- **Pre-condition:** Pilot sales, GRN, and expenses recorded today.
- **Action:** Open **Reports** module and inspect **Sales**, **Profitability**, **Inventory**, **Purchasing**, and **Customers** tabs, plus CSV export.
- **Expected:** Each tab loads live PostgreSQL aggregates; gross sales, discounts, returns, COGS, net sales, and MWAC inventory valuation reconcile with underlying receipts/invoices.
- **Result:** ☐ PASS ☐ FAIL

### TC-DASH-01: Executive Control Center KPIs
- **Pre-condition:** Today's sales, expenses, and supplier liabilities exist.
- **Action:** Open **Dashboard** home screen (`GET /api/v1/dashboard/control-center`).
- **Expected:** Displays Today's Gross Sales, Net Sales, Gross Profit, Operating Expenses, Operating Result, Cash Balance, Bank Balance, Current Inventory Valuation, Outstanding Supplier Liabilities, and Invoice Count with prior-period comparisons and non-negative integrity.
- **Result:** ☐ PASS ☐ FAIL

---

## 8. Infrastructure, Telemetry, Backup & Recovery Drills

### TC-OPS-01: Liveness, Readiness & Version Headers
- **Pre-condition:** Deployed system running.
- **Action:** Run `./scripts/smoke-test.sh` with `EXPECT_SWAGGER_DISABLED=true`.
- **Expected:** `/api/v1/health` returns `version` & `environment:"production"`, `/api/v1/health/db` returns `database:"up"`, `/api/docs` returns `404`, and `SMOKE_TEST_OK` prints.
- **Result:** ☐ PASS ☐ FAIL

### TC-OPS-02: Audit Trail & Structured Operational Logs (No Secrets)
- **Pre-condition:** Login failures, RBAC 403, POS checkout, and product edits executed above.
- **Action:** Inspect container logs (`docker compose -f docker-compose.prod.yml logs api`) and query DB read-only (`SELECT action, entity_type, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 15;`). *(Note: AuditLog is persisted in PostgreSQL and container logs; there is no separate Audit Log UI screen in `apps/web`.)*
- **Expected:** `AUTH_FAILURE`, `RBAC_DENIED`, and `POS_CHECKOUT_FAILED` events include `requestId` & `version`, database `audit_logs` records business actions, and **zero** plaintext passwords, refresh tokens, or full auth headers appear anywhere in logs.
- **Result:** ☐ PASS ☐ FAIL

### TC-OPS-03: Encrypted Backup & Isolated Restore Drill
- **Pre-condition:** `BACKUP_ENCRYPTION_KEY` set; `PG_CONTAINER=tala-erp-postgres-prod`.
- **Action:** Execute `./scripts/backup-postgres.sh /var/backups/tala-erp`, then run `./scripts/restore-postgres.sh <latest.dump.enc> --verify-isolated`.
- **Expected:** `BACKUP_OK` prints, SHA-256 self-check succeeds, and `RESTORE_VERIFICATION_OK` restores migrations, stores, roles, and permissions cleanly into an ephemeral database without modifying production data.
- **Result:** ☐ PASS ☐ FAIL

---

## Summary & Pilot Authorization

| Section | Cases | PASS | FAIL | SKIP |
|---|---|---|---|---|
| 1. Auth, Lockout, RTL & RBAC | 5 | | | |
| 2. Products & Inventory | 4 | | | |
| 3. POS Cash Shifts & Checkout | 9 | | | |
| 4. Sales Returns | 2 | | | |
| 5. Suppliers & Purchasing | 3 | | | |
| 6. Expenses & Non-POS Revenue | 2 | | | |
| 7. BI Reports & Dashboard | 2 | | | |
| 8. Infra, Telemetry & Backups | 3 | | | |
| **TOTAL** | **30** | | | |

**Pilot Verdict:** ☐ **GO** &nbsp;|&nbsp; ☐ **CONDITIONAL GO** &nbsp;|&nbsp; ☐ **NO-GO**  
**Tester Signature:** ___________________________ &nbsp; **Date:** ___________________________
