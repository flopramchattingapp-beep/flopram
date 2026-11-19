import { Router, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate, AuthRequest } from "../middleware/auth";

const router = Router();
const prisma: any = new PrismaClient();

async function requireBusiness(req: AuthRequest, res: Response): Promise<boolean> {
  const profile = await prisma.businessProfile.findUnique({ where: { userId: req.userId! }, select: { id: true } });
  if (!profile) { res.status(404).json({ error: "Create a business profile first" }); return false; }
  return true;
}

// Inventory is private to the owning business account. Stock adjustments
// and the ledger entry commit atomically; clients never set quantityAfter.
router.get("/inventory", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (!(await requireBusiness(req, res))) return;
    const [items, lowStock] = await Promise.all([
      prisma.catalogItem.findMany({
        where: { ownerId: req.userId! },
        select: { id: true, name: true, sku: true, trackInventory: true, stockQuantity: true, lowStockThreshold: true, isPublished: true, updatedAt: true },
        orderBy: { name: "asc" }, take: 500,
      }),
      prisma.catalogItem.count({
        where: { ownerId: req.userId!, trackInventory: true, stockQuantity: { lte: prisma.catalogItem.fields.lowStockThreshold } },
      }).catch(() => 0),
    ]);
    return res.json({ items, lowStock: items.filter((item: any) => item.trackInventory && typeof item.stockQuantity === "number" && item.stockQuantity <= item.lowStockThreshold).length });
  } catch { return res.status(500).json({ error: "Unable to load inventory" }); }
});

router.patch("/inventory/:itemId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (!(await requireBusiness(req, res))) return;
    const item = await prisma.catalogItem.findFirst({ where: { id: req.params.itemId, ownerId: req.userId! } });
    if (!item) return res.status(404).json({ error: "Catalog item not found" });
    const { trackInventory, stockQuantity, lowStockThreshold, sku, adjustment, reason, note } = req.body || {};
    if (typeof trackInventory !== "undefined" && typeof trackInventory !== "boolean") return res.status(400).json({ error: "trackInventory must be boolean" });
    if (typeof lowStockThreshold !== "undefined" && (!Number.isInteger(lowStockThreshold) || lowStockThreshold < 0 || lowStockThreshold > 1000000)) return res.status(400).json({ error: "Invalid low-stock threshold" });
    if (typeof stockQuantity !== "undefined" && (!Number.isInteger(stockQuantity) || stockQuantity < 0 || stockQuantity > 100000000)) return res.status(400).json({ error: "Stock must be a non-negative whole number" });
    if (typeof adjustment !== "undefined" && (!Number.isInteger(adjustment) || adjustment === 0 || Math.abs(adjustment) > 1000000)) return res.status(400).json({ error: "Adjustment must be a non-zero whole number" });
    if (typeof sku !== "undefined" && sku !== null && (typeof sku !== "string" || sku.length > 80)) return res.status(400).json({ error: "SKU is too long" });
    if (typeof reason !== "undefined" && (typeof reason !== "string" || reason.length > 80)) return res.status(400).json({ error: "Invalid movement reason" });
    if (typeof note !== "undefined" && (typeof note !== "string" || note.length > 500)) return res.status(400).json({ error: "Note is too long" });

    const result = await prisma.$transaction(async (tx: any) => {
      const current = await tx.catalogItem.findFirst({ where: { id: item.id, ownerId: req.userId! } });
      if (!current) throw new Error("ITEM_NOT_FOUND");
      const nextTracked = typeof trackInventory === "boolean" ? trackInventory : current.trackInventory;
      const base = typeof current.stockQuantity === "number" ? current.stockQuantity : 0;
      const next = typeof adjustment === "number" ? base + adjustment : (typeof stockQuantity === "number" ? stockQuantity : current.stockQuantity);
      if (typeof next === "number" && next < 0) throw new Error("INSUFFICIENT_STOCK");
      const updated = await tx.catalogItem.update({
        where: { id: item.id },
        data: {
          trackInventory: nextTracked,
          ...(typeof next === "number" ? { stockQuantity: next } : {}),
          ...(typeof lowStockThreshold === "number" ? { lowStockThreshold } : {}),
          ...(typeof sku !== "undefined" ? { sku: sku?.trim() || null } : {}),
        },
        select: { id: true, name: true, sku: true, trackInventory: true, stockQuantity: true, lowStockThreshold: true },
      });
      if (typeof adjustment === "number") {
        await tx.inventoryMovement.create({ data: {
          ownerId: req.userId!, catalogItemId: item.id, delta: adjustment,
          quantityAfter: next, reason: (reason || "MANUAL_ADJUSTMENT").trim(),
          note: note?.trim() || null,
        } });
      }
      return updated;
    });
    return res.json(result);
  } catch (err: any) {
    if (err.message === "INSUFFICIENT_STOCK") return res.status(409).json({ error: "Stock cannot become negative" });
    if (err.message === "ITEM_NOT_FOUND") return res.status(404).json({ error: "Catalog item not found" });
    return res.status(500).json({ error: "Unable to update inventory" });
  }
});

router.get("/inventory/:itemId/movements", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (!(await requireBusiness(req, res))) return;
    const item = await prisma.catalogItem.findFirst({ where: { id: req.params.itemId, ownerId: req.userId! }, select: { id: true } });
    if (!item) return res.status(404).json({ error: "Catalog item not found" });
    const rows = await prisma.inventoryMovement.findMany({
      where: { ownerId: req.userId!, catalogItemId: item.id },
      orderBy: { createdAt: "desc" }, take: 100,
    });
    return res.json(rows);
  } catch { return res.status(500).json({ error: "Unable to load stock history" }); }
});

// CRM customers are derived from actual orders/bookings; profile data is
// read-only, while private notes/tags are editable by the business owner.
router.get("/customers", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (!(await requireBusiness(req, res))) return;
    const [orders, bookings, records] = await Promise.all([
      prisma.order.findMany({ where: { businessOwnerId: req.userId! }, select: { customerId: true, createdAt: true } }),
      prisma.booking.findMany({ where: { businessOwnerId: req.userId! }, select: { customerId: true, createdAt: true } }),
      prisma.businessCustomer.findMany({ where: { ownerId: req.userId! } }),
    ]);
    const ids = Array.from(new Set([...orders.map((x: any) => x.customerId), ...bookings.map((x: any) => x.customerId)]));
    const users = await prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, username: true, avatar: true, createdAt: true },
    });
    const byCustomer = new Map(records.map((r: any) => [r.customerId, r]));
    const activity = new Map<string, Date>();
    for (const x of [...orders, ...bookings]) {
      const prev = activity.get(x.customerId);
      if (!prev || x.createdAt > prev) activity.set(x.customerId, x.createdAt);
    }
    return res.json(users.map((u: any) => ({
      ...u, notes: (byCustomer.get(u.id) as any)?.notes || "",
      tags: (byCustomer.get(u.id) as any)?.tags || [],
      lastContactAt: (byCustomer.get(u.id) as any)?.lastContactAt || activity.get(u.id) || null,
      orderCount: orders.filter((x: any) => x.customerId === u.id).length,
      bookingCount: bookings.filter((x: any) => x.customerId === u.id).length,
    })).sort((a: any, b: any) => new Date(b.lastContactAt || 0).getTime() - new Date(a.lastContactAt || 0).getTime()));
  } catch { return res.status(500).json({ error: "Unable to load customer records" }); }
});

router.put("/customers/:customerId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (!(await requireBusiness(req, res))) return;
    const customerId = req.params.customerId;
    if (customerId === req.userId) return res.status(400).json({ error: "A business cannot add itself as a customer" });
    const hasRelationship = await prisma.order.count({ where: { businessOwnerId: req.userId!, customerId } })
      + await prisma.booking.count({ where: { businessOwnerId: req.userId!, customerId } });
    if (!hasRelationship) return res.status(404).json({ error: "Customer has no order or booking with this business" });
    const { notes, tags, lastContactAt } = req.body || {};
    if (typeof notes !== "undefined" && (typeof notes !== "string" || notes.length > 3000)) return res.status(400).json({ error: "Notes must be 3000 characters or fewer" });
    if (typeof tags !== "undefined" && (!Array.isArray(tags) || tags.length > 20 || tags.some((t: any) => typeof t !== "string" || t.length > 40))) return res.status(400).json({ error: "Provide up to 20 short text tags" });
    const data: any = {};
    if (typeof notes !== "undefined") data.notes = notes.trim() || null;
    if (typeof tags !== "undefined") data.tags = Array.from(new Set(tags.map((t: string) => t.trim()).filter(Boolean)));
    if (typeof lastContactAt !== "undefined") {
      const date = lastContactAt ? new Date(lastContactAt) : null;
      if (date && Number.isNaN(date.getTime())) return res.status(400).json({ error: "Invalid contact date" });
      data.lastContactAt = date;
    }
    const row = await prisma.businessCustomer.upsert({
      where: { ownerId_customerId: { ownerId: req.userId!, customerId } },
      create: { ownerId: req.userId!, customerId, ...data },
      update: data,
    });
    return res.json(row);
  } catch { return res.status(500).json({ error: "Unable to save customer record" }); }
});

export default router;
