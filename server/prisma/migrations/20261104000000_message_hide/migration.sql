-- MessageHide: per-user message hiding ("Delete for Me").
-- Mirrors the StarredMessage join-table pattern (userId + messageId reversed
-- unique, cascade deletes on both sides).
-- Additive only: CREATE TABLE / CREATE INDEX / ADD FOREIGN KEY. No backfill:
-- the table starts empty, so no existing message changes visibility and no
-- data is transformed. Repeated hides are idempotent via the composite unique.

-- CreateTable
CREATE TABLE "MessageHide" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,

    CONSTRAINT "MessageHide_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MessageHide_userId_messageId_key" ON "MessageHide"("userId", "messageId");

-- CreateIndex
CREATE INDEX "MessageHide_messageId_idx" ON "MessageHide"("messageId");

-- AddForeignKey
ALTER TABLE "MessageHide" ADD CONSTRAINT "MessageHide_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageHide" ADD CONSTRAINT "MessageHide_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;
