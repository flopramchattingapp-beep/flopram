-- PushConfig: server-owned VAPID key pair used when the deployment does not
-- provide VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY. One row ("default") is created
-- lazily on first use; the primary key makes concurrent creation safe.
--
-- Additive only: CREATE TABLE. The table starts empty, so no existing row is
-- changed and no backfill is required.

-- CreateTable
CREATE TABLE "PushConfig" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "publicKey" TEXT NOT NULL,
    "privateKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PushConfig_pkey" PRIMARY KEY ("id")
);
