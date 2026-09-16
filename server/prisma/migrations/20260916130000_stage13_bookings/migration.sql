-- Stage 13 booking & scheduling foundation.
-- Scope is exactly the working-tree delta vs 08976d4 (Stage 12):
--   1. BusinessProfile.timezone (nullable IANA name; null = UTC)
--   2. CatalogItem.durationMinutes (nullable service duration)
--   3. BusinessHours table (structured weekly availability)
--   4. Booking table with relations/indexes.
-- Non-destructive: only ADD COLUMN / CREATE TABLE / CREATE INDEX /
-- ADD CONSTRAINT. No data backfill is required: every addition is
-- nullable or carries a default, and there is no legacy scheduling
-- data to convert (no booking domain existed before this stage).

-- AlterTable
ALTER TABLE "BusinessProfile" ADD COLUMN     "timezone" TEXT;

-- AlterTable
ALTER TABLE "CatalogItem" ADD COLUMN     "durationMinutes" INTEGER;

-- CreateTable
CREATE TABLE "BusinessHours" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "openMinutes" INTEGER NOT NULL DEFAULT 540,
    "closeMinutes" INTEGER NOT NULL DEFAULT 1020,
    "isClosed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessHours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Booking" (
    "id" TEXT NOT NULL,
    "bookingNumber" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "businessOwnerId" TEXT NOT NULL,
    "catalogItemId" TEXT,
    "serviceName" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "customerNote" TEXT,
    "businessNote" TEXT,
    "cancelReason" TEXT,
    "clientKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BusinessHours_ownerId_idx" ON "BusinessHours"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessHours_ownerId_dayOfWeek_key" ON "BusinessHours"("ownerId", "dayOfWeek");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_bookingNumber_key" ON "Booking"("bookingNumber");

-- CreateIndex
CREATE INDEX "Booking_customerId_createdAt_idx" ON "Booking"("customerId", "createdAt");

-- CreateIndex
CREATE INDEX "Booking_businessOwnerId_startAt_idx" ON "Booking"("businessOwnerId", "startAt");

-- CreateIndex
CREATE INDEX "Booking_businessOwnerId_createdAt_idx" ON "Booking"("businessOwnerId", "createdAt");

-- CreateIndex
CREATE INDEX "Booking_status_idx" ON "Booking"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_customerId_clientKey_key" ON "Booking"("customerId", "clientKey");

-- AddForeignKey
ALTER TABLE "BusinessHours" ADD CONSTRAINT "BusinessHours_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_businessOwnerId_fkey" FOREIGN KEY ("businessOwnerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_catalogItemId_fkey" FOREIGN KEY ("catalogItemId") REFERENCES "CatalogItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
