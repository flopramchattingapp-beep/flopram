-- Flopram 4.4.6 — group status parity (expiresAt, likes, views).
-- Mirrors the 1-1 Status / StatusLike / StatusView tables.
--
-- NOTE: the server deploys with `prisma db push` (render.yaml), NOT
-- `prisma migrate deploy`, so this file is documentary / for manual
-- apply and for `prisma migrate dev` locally. `db push` applies the
-- same changes from schema.prisma on the next deploy.
-- expiresAt is nullable so pre-4.4.6 rows stay visible (the list route
-- treats NULL as unexpired); new rows always get now()+24h.

ALTER TABLE "GroupStatus" ADD COLUMN "expiresAt" TIMESTAMP(3);

CREATE TABLE "GroupStatusLike" (
    "id" TEXT NOT NULL,
    "groupStatusId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GroupStatusLike_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GroupStatusView" (
    "id" TEXT NOT NULL,
    "groupStatusId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GroupStatusView_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GroupStatusLike_groupStatusId_userId_key" ON "GroupStatusLike"("groupStatusId", "userId");
CREATE UNIQUE INDEX "GroupStatusView_groupStatusId_userId_key" ON "GroupStatusView"("groupStatusId", "userId");

ALTER TABLE "GroupStatusLike" ADD CONSTRAINT "GroupStatusLike_groupStatusId_fkey"
  FOREIGN KEY ("groupStatusId") REFERENCES "GroupStatus"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GroupStatusLike" ADD CONSTRAINT "GroupStatusLike_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GroupStatusView" ADD CONSTRAINT "GroupStatusView_groupStatusId_fkey"
  FOREIGN KEY ("groupStatusId") REFERENCES "GroupStatus"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GroupStatusView" ADD CONSTRAINT "GroupStatusView_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
