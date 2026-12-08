-- Flopram 4.4.6 — per-contact status mute + per-status audience (Phase 4).
--
-- NOTE: the server deploys with `prisma db push` (render.yaml), NOT
-- `prisma migrate deploy`, so this file is documentary / for manual
-- apply and for `prisma migrate dev` locally. `db push` applies the
-- same changes from schema.prisma on the next deploy.
-- Status.audience / audienceUserIds default to "everyone" / "[]" so
-- existing rows behave exactly as before (visible to everyone).

ALTER TABLE "Status" ADD COLUMN "audience" TEXT NOT NULL DEFAULT 'everyone';
ALTER TABLE "Status" ADD COLUMN "audienceUserIds" TEXT NOT NULL DEFAULT '[]';

CREATE TABLE "StatusMute" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mutedUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StatusMute_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StatusMute_userId_mutedUserId_key" ON "StatusMute"("userId", "mutedUserId");

ALTER TABLE "StatusMute" ADD CONSTRAINT "StatusMute_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StatusMute" ADD CONSTRAINT "StatusMute_mutedUserId_fkey"
  FOREIGN KEY ("mutedUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
