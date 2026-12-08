-- Flopram 4.4.6 — scheduled message delivery claiming + bounded retries.
--
-- NOTE: the server deploys with `prisma db push` (render.yaml), NOT
-- `prisma migrate deploy`, so this file is documentary / for manual
-- apply and for `prisma migrate dev` locally. `db push` applies the
-- same changes from schema.prisma on the next deploy.
--
-- claimedAt: short delivery lease for the atomic-claim worker
-- (server/src/index.ts processScheduledMessages). attempts: delivery
-- tries so far. failed: retired after a permanent failure (chat deleted
-- / sender left) or 5 failed attempts — never retried again. lastError:
-- last failure reason, for debugging.

ALTER TABLE "ScheduledMessage" ADD COLUMN "claimedAt" TIMESTAMP(3);
ALTER TABLE "ScheduledMessage" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ScheduledMessage" ADD COLUMN "failed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ScheduledMessage" ADD COLUMN "lastError" TEXT;

CREATE INDEX "ScheduledMessage_chatId_idx" ON "ScheduledMessage"("chatId");
