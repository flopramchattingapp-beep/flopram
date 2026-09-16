-- Stage 12 money + payments schema migration.
-- Scope is exactly the working-tree delta vs 492593e (Stage 11):
--   1. CatalogItem.priceCents (nullable canonical minor units)
--   2. PaymentAttempt + PaymentEvent tables with relations/indexes.
-- Non-destructive: only ADD COLUMN / CREATE TABLE / CREATE INDEX /
-- ADD CONSTRAINT, plus a guarded backfill UPDATE. The legacy
-- CatalogItem.price Float column is NOT altered or dropped.

-- AlterTable
ALTER TABLE "CatalogItem" ADD COLUMN     "priceCents" INTEGER;

-- CreateTable
CREATE TABLE "PaymentAttempt" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "businessOwnerId" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'INITIATED',
    "provider" TEXT NOT NULL DEFAULT 'none',
    "providerReference" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "failureCode" TEXT,
    "failureMessage" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentEvent" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "attemptId" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAttempt_providerReference_key" ON "PaymentAttempt"("providerReference");

-- CreateIndex
CREATE INDEX "PaymentAttempt_orderId_idx" ON "PaymentAttempt"("orderId");

-- CreateIndex
CREATE INDEX "PaymentAttempt_customerId_idx" ON "PaymentAttempt"("customerId");

-- CreateIndex
CREATE INDEX "PaymentAttempt_businessOwnerId_idx" ON "PaymentAttempt"("businessOwnerId");

-- CreateIndex
CREATE INDEX "PaymentAttempt_status_idx" ON "PaymentAttempt"("status");

-- CreateIndex
CREATE INDEX "PaymentAttempt_createdAt_idx" ON "PaymentAttempt"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAttempt_orderId_idempotencyKey_key" ON "PaymentAttempt"("orderId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "PaymentEvent_attemptId_idx" ON "PaymentEvent"("attemptId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentEvent_provider_eventId_key" ON "PaymentEvent"("provider", "eventId");

-- AddForeignKey
ALTER TABLE "PaymentAttempt" ADD CONSTRAINT "PaymentAttempt_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAttempt" ADD CONSTRAINT "PaymentAttempt_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAttempt" ADD CONSTRAINT "PaymentAttempt_businessOwnerId_fkey" FOREIGN KEY ("businessOwnerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentEvent" ADD CONSTRAINT "PaymentEvent_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "PaymentAttempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill canonical minor units for pre-existing catalog rows.
-- Matches the application's priceInputToCents() semantics
-- (Math.round(major * 100); inputs are validated non-negative, and
-- PostgreSQL ROUND(numeric) rounds half away from zero, identical for
-- non-negative values). Guarded: only rows still missing priceCents are
-- touched, so the statement is idempotent and rerunnable. Legacy "price"
-- values are read, never rewritten or deleted here.
UPDATE "CatalogItem"
SET "priceCents" = ROUND(("price" * 100))::int, "updatedAt" = NOW()
WHERE "priceCents" IS NULL AND "price" IS NOT NULL;
