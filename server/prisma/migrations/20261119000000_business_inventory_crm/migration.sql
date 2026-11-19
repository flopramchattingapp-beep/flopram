-- Business inventory + CRM foundation (additive, legacy-safe).
ALTER TABLE "CatalogItem"
  ADD COLUMN "sku" TEXT,
  ADD COLUMN "trackInventory" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "stockQuantity" INTEGER,
  ADD COLUMN "lowStockThreshold" INTEGER NOT NULL DEFAULT 5;

CREATE INDEX "CatalogItem_ownerId_sku_idx" ON "CatalogItem"("ownerId", "sku");

CREATE TABLE "InventoryMovement" (
  "id" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "catalogItemId" TEXT NOT NULL,
  "delta" INTEGER NOT NULL,
  "quantityAfter" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InventoryMovement_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "InventoryMovement_ownerId_createdAt_idx" ON "InventoryMovement"("ownerId", "createdAt");
CREATE INDEX "InventoryMovement_catalogItemId_createdAt_idx" ON "InventoryMovement"("catalogItemId", "createdAt");
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_catalogItemId_fkey"
  FOREIGN KEY ("catalogItemId") REFERENCES "CatalogItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "BusinessCustomer" (
  "id" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "notes" TEXT,
  "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "lastContactAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BusinessCustomer_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "BusinessCustomer_ownerId_customerId_key" ON "BusinessCustomer"("ownerId", "customerId");
CREATE INDEX "BusinessCustomer_ownerId_updatedAt_idx" ON "BusinessCustomer"("ownerId", "updatedAt");
CREATE INDEX "BusinessCustomer_customerId_idx" ON "BusinessCustomer"("customerId");
ALTER TABLE "BusinessCustomer" ADD CONSTRAINT "BusinessCustomer_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BusinessCustomer" ADD CONSTRAINT "BusinessCustomer_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
