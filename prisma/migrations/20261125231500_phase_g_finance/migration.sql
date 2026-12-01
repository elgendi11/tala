-- CreateEnum
CREATE TYPE "ExpenseStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'PAID', 'PARTIALLY_PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RevenueStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REVERSED');

-- CreateEnum
CREATE TYPE "RecurringFrequency" AS ENUM ('WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY');

-- CreateEnum
CREATE TYPE "FinancialChannel" AS ENUM ('CASH', 'BANK');

-- CreateEnum
CREATE TYPE "MovementDirection" AS ENUM ('IN', 'OUT');

-- DropIndex
DROP INDEX "expenses_storeId_expenseDate_idx";

-- DropIndex
DROP INDEX "revenue_entries_storeId_recognizedAt_idx";

-- AlterTable
ALTER TABLE "expense_categories" ADD COLUMN     "parentId" UUID;

-- AlterTable
ALTER TABLE "expenses" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "approvedById" UUID,
ADD COLUMN     "attachmentUrl" VARCHAR(512),
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "createdById" UUID,
ADD COLUMN     "dueDate" TIMESTAMP(3),
ADD COLUMN     "paidAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "referenceNumber" VARCHAR(64) NOT NULL,
ADD COLUMN     "rejectedReason" VARCHAR(255),
ADD COLUMN     "reversalOfId" UUID,
ADD COLUMN     "status" "ExpenseStatus" NOT NULL DEFAULT 'DRAFT',
ADD COLUMN     "submittedAt" TIMESTAMP(3),
ADD COLUMN     "supplierId" UUID;

-- AlterTable
ALTER TABLE "revenue_entries" ADD COLUMN     "approvedById" UUID,
ADD COLUMN     "attachmentUrl" VARCHAR(512),
ADD COLUMN     "cashShiftId" UUID,
ADD COLUMN     "channel" "FinancialChannel",
ADD COLUMN     "createdById" UUID,
ADD COLUMN     "customerId" UUID,
ADD COLUMN     "notes" VARCHAR(255),
ADD COLUMN     "payerName" VARCHAR(150),
ADD COLUMN     "paymentMethodCode" VARCHAR(32),
ADD COLUMN     "referenceNumber" VARCHAR(64),
ADD COLUMN     "revenueCategoryId" UUID,
ADD COLUMN     "status" "RevenueStatus" NOT NULL DEFAULT 'APPROVED';

-- CreateTable
CREATE TABLE "expense_payments" (
    "id" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "expenseId" UUID NOT NULL,
    "paidById" UUID,
    "cashShiftId" UUID,
    "amount" DECIMAL(14,2) NOT NULL,
    "paymentMethodCode" VARCHAR(32) NOT NULL,
    "channel" "FinancialChannel" NOT NULL DEFAULT 'CASH',
    "reference" VARCHAR(128),
    "idempotencyKey" VARCHAR(128) NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "expense_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recurring_expenses" (
    "id" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "vendor" VARCHAR(150) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "frequency" "RecurringFrequency" NOT NULL DEFAULT 'MONTHLY',
    "nextRunDate" TIMESTAMP(3) NOT NULL,
    "notes" VARCHAR(255),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recurring_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "revenue_categories" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "nameAr" VARCHAR(120) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "revenue_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financial_movements" (
    "id" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "channel" "FinancialChannel" NOT NULL,
    "direction" "MovementDirection" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "sourceType" VARCHAR(64) NOT NULL,
    "sourceId" UUID NOT NULL,
    "referenceKey" VARCHAR(160) NOT NULL,
    "cashMovementId" UUID,
    "performedById" UUID,
    "notes" VARCHAR(255),
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "financial_movements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "expense_payments_expenseId_idx" ON "expense_payments"("expenseId");

-- CreateIndex
CREATE UNIQUE INDEX "expense_payments_storeId_idempotencyKey_key" ON "expense_payments"("storeId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "recurring_expenses_storeId_isActive_nextRunDate_idx" ON "recurring_expenses"("storeId", "isActive", "nextRunDate");

-- CreateIndex
CREATE UNIQUE INDEX "revenue_categories_name_key" ON "revenue_categories"("name");

-- CreateIndex
CREATE INDEX "financial_movements_storeId_channel_occurredAt_idx" ON "financial_movements"("storeId", "channel", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "financial_movements_storeId_referenceKey_key" ON "financial_movements"("storeId", "referenceKey");

-- CreateIndex
CREATE INDEX "expenses_storeId_expenseDate_status_idx" ON "expenses"("storeId", "expenseDate", "status");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_storeId_referenceNumber_key" ON "expenses"("storeId", "referenceNumber");

-- CreateIndex
CREATE INDEX "revenue_entries_storeId_recognizedAt_status_idx" ON "revenue_entries"("storeId", "recognizedAt", "status");

-- CreateIndex
CREATE UNIQUE INDEX "revenue_entries_storeId_sourceType_sourceId_key" ON "revenue_entries"("storeId", "sourceType", "sourceId");

-- AddForeignKey
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "expense_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_payments" ADD CONSTRAINT "expense_payments_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "expenses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "expense_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "revenue_entries" ADD CONSTRAINT "revenue_entries_revenueCategoryId_fkey" FOREIGN KEY ("revenueCategoryId") REFERENCES "revenue_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_movements" ADD CONSTRAINT "financial_movements_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

