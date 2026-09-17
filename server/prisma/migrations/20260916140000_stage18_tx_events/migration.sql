-- Stage 18 transaction events (derived delivery/read model).
-- Scope is exactly the working-tree delta vs 140cca7 (Stage 17):
--   1. TransactionEvent table with deterministic unique eventKey.
-- Non-destructive: CREATE TABLE / CREATE INDEX / ADD CONSTRAINT only.
-- No backfill is required: the table is new and there is no legacy
-- event data to convert. Events are derived going forward; past
-- transactions simply have no event rows (the domains stay authoritative).

-- CreateTable
CREATE TABLE "TransactionEvent" (
    "id" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TransactionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TransactionEvent_eventKey_key" ON "TransactionEvent"("eventKey");

-- CreateIndex
CREATE INDEX "TransactionEvent_recipientId_createdAt_idx" ON "TransactionEvent"("recipientId", "createdAt");

-- CreateIndex
CREATE INDEX "TransactionEvent_recipientId_read_createdAt_idx" ON "TransactionEvent"("recipientId", "read", "createdAt");

-- AddForeignKey
ALTER TABLE "TransactionEvent" ADD CONSTRAINT "TransactionEvent_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
