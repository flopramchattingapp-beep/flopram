import { Router, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate, AuthRequest } from "../middleware/auth";
import { validateQuantity } from "../lib/cart";
import {
  generateOrderNumber,
  canTransition,
  groupLinesForOrders,
  cleanCustomerNote,
  cleanClientKey,
  toPublicOrder,
  ORDER_LIMITS,
} from "../lib/order";
import {
  recordTransactionEvent,
  orderCreatedCopy,
  orderStatusCopy,
} from "../lib/transactionEvents";

const router = Router();
const prisma: any = new PrismaClient();

// Bounded shapes for both customer and business reads. Customer rows
// never include email/phone; business rows never include tokens.
const ORDER_READ_SELECT = {
  id: true,
  orderNumber: true,
  status: true,
  currency: true,
  subtotalCents: true,
  totalCents: true,
  customerNote: true,
  createdAt: true,
  updatedAt: true,
  customer: { select: { id: true, username: true, avatar: true } },
  paymentAttempts: {
    select: { status: true, updatedAt: true, completedAt: true },
    orderBy: { createdAt: "desc" as const },
    take: 1,
  },
  businessOwner: {
    select: {
      id: true,
      username: true,
      avatar: true,
      isVerified: true,
      businessProfile: { select: { businessName: true } },
    },
  },
  items: {
    select: {
      id: true,
      itemName: true,
      itemKind: true,
      description: true,
      unitPriceCents: true,
      currency: true,
      quantity: true,
      lineTotalCents: true,
      categoryName: true,
    },
    orderBy: { createdAt: "asc" as const },
  },
} as const;

const ORDER_LIST_SELECT = {
  id: true,
  orderNumber: true,
  status: true,
  currency: true,
  subtotalCents: true,
  totalCents: true,
  createdAt: true,
  updatedAt: true,
  customer: { select: { id: true, username: true, avatar: true } },
  businessOwner: {
    select: {
      id: true,
      username: true,
      avatar: true,
      isVerified: true,
      businessProfile: { select: { businessName: true } },
    },
  },
  items: { select: { id: true, quantity: true } },
} as const;

// Exported for the read-only activity feed (Stage 14): same bounded,
// allowlisted shape, no second source of truth for "what a list row is".
export { ORDER_LIST_SELECT };

// ─── Business reads/writes FIRST so "business" never matches :id ───

router.get("/business/orders", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await prisma.order.findMany({
      where: { businessOwnerId: req.userId! },
      select: ORDER_LIST_SELECT,
      orderBy: { createdAt: "desc" },
      take: ORDER_LIMITS.listTake,
    });
    return res.json(rows.map(toPublicOrder));
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.get("/business/orders/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const row = await prisma.order.findFirst({
      where: { id: req.params.id, businessOwnerId: req.userId! },
      select: ORDER_READ_SELECT,
    });
    if (!row) return res.status(404).json({ error: "Order not found" });
    return res.json(toPublicOrder(row));
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.patch("/business/orders/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const next = typeof (req.body as any)?.status === "string" ? (req.body as any).status.trim().toUpperCase() : "";
    const row = await prisma.order.findFirst({
      where: { id: req.params.id, businessOwnerId: req.userId! },
      select: { id: true, status: true },
    });
    if (!row) return res.status(404).json({ error: "Order not found" });
    if (!canTransition(row.status, next, "business")) {
      return res.status(400).json({ error: `Cannot move this order from ${row.status} to ${next || "that state"}` });
    }
    const updated = await prisma.order.update({
      where: { id: req.params.id },
      data: { status: next },
      select: ORDER_READ_SELECT,
    });
    const dto: any = toPublicOrder(updated);
    // Stage 18: best-effort customer event. The status write above is
    // authoritative; a failed event row must never fail this response.
    try {
      await recordTransactionEvent(
        prisma,
        {
          kind: "ORDER_STATUS_CHANGED",
          entityType: "order",
          entityId: dto.id,
          recipientId: dto.customer?.id,
          ...orderStatusCopy({
            orderNumber: dto.orderNumber,
            status: next,
            totalCents: dto.totalCents,
            currency: dto.currency,
            itemCount: dto.itemCount,
            businessName: dto.business?.businessName ?? null,
            customerName: null,
          }),
        },
        { toStatus: next }
      );
    } catch (e: any) {
      console.error("tx event failed:", { kind: "ORDER_STATUS_CHANGED", orderId: dto.id });
    }
    return res.json(dto);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Customer reads ───

router.get("/", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await prisma.order.findMany({
      where: { customerId: req.userId! },
      select: ORDER_LIST_SELECT,
      orderBy: { createdAt: "desc" },
      take: ORDER_LIMITS.listTake,
    });
    return res.json(rows.map(toPublicOrder));
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.get("/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const row = await prisma.order.findFirst({
      where: { id: req.params.id, customerId: req.userId! },
      select: ORDER_READ_SELECT,
    });
    if (!row) return res.status(404).json({ error: "Order not found" });
    return res.json(toPublicOrder(row));
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post("/:id/cancel", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const row = await prisma.order.findFirst({
      where: { id: req.params.id, customerId: req.userId! },
      select: { id: true, status: true },
    });
    if (!row) return res.status(404).json({ error: "Order not found" });
    if (!canTransition(row.status, "CANCELLED", "customer")) {
      return res.status(400).json({ error: "This order can no longer be cancelled" });
    }
    const updated = await prisma.order.update({
      where: { id: req.params.id },
      data: { status: "CANCELLED" },
      select: ORDER_READ_SELECT,
    });
    const cancelled: any = toPublicOrder(updated);
    // Stage 18: the business must see the customer's cancellation.
    try {
      await recordTransactionEvent(
        prisma,
        {
          kind: "ORDER_STATUS_CHANGED",
          entityType: "order",
          entityId: cancelled.id,
          recipientId: cancelled.business?.userId,
          ...orderStatusCopy({
            orderNumber: cancelled.orderNumber,
            status: "CANCELLED",
            totalCents: cancelled.totalCents,
            currency: cancelled.currency,
            itemCount: cancelled.itemCount,
            businessName: null,
            customerName: cancelled.customer?.username ?? null,
          }),
        },
        { toStatus: "CANCELLED" }
      );
    } catch (e: any) {
      console.error("tx event failed:", { kind: "ORDER_STATUS_CHANGED", orderId: cancelled.id });
    }
    return res.json(cancelled);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Cart → orders: atomic per-business conversion ───

const CART_LINE_SELECT = {
  id: true,
  quantity: true,
  catalogItem: {
    select: {
      id: true,
      kind: true,
      name: true,
      description: true,
      price: true,
      priceCents: true,
      currency: true,
      isPublished: true,
      ownerId: true,
      category: { select: { id: true, name: true } },
    },
  },
} as const;

function uniqueTarget(err: any): string[] {
  const t = err?.meta?.target;
  return Array.isArray(t) ? t.map(String) : [];
}

function isUniqueConflict(err: any): boolean {
  return !!err && (err.code === "P2002" || String(err.message || "").includes("Unique constraint"));
}

router.post("/", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const customerId = req.userId!;
    const note = cleanCustomerNote((req.body as any)?.note);
    const headerKey = req.headers["x-idempotency-key"];
    const clientKey = cleanClientKey(typeof headerKey === "string" ? headerKey : null);

    const loadLines = (db: any) =>
      db.cartItem.findMany({
        where: { cart: { userId: customerId } },
        select: CART_LINE_SELECT,
        orderBy: { createdAt: "asc" as const },
        take: 500,
      });

    const toGroups = (rows: any[]) => {
      if (rows.length === 0) {
        throw { status: 400, body: { error: "Your cart is empty." } };
      }
      for (const r of rows) {
        // Quantities come from the caller's OWN cart rows (never the
        // request body), revalidated here against the same bounds.
        if (!validateQuantity(r.quantity).ok) {
          throw { status: 400, body: { error: "A cart line has an invalid quantity. Please review your cart." } };
        }
      }
      try {
        return groupLinesForOrders(
          rows.map((r) => ({
            lineId: r.id,
            quantity: r.quantity,
            item: r.catalogItem
              ? {
                  id: r.catalogItem.id,
                  kind: r.catalogItem.kind,
                  name: r.catalogItem.name,
                  description: r.catalogItem.description,
                  price: r.catalogItem.price,
                  priceCents: r.catalogItem.priceCents,
                  currency: r.catalogItem.currency,
                  isPublished: r.catalogItem.isPublished,
                  ownerId: r.catalogItem.ownerId,
                  category: r.catalogItem.category,
                }
              : null,
          }))
        );
      } catch (e: any) {
        // Honest domain errors (unavailable/unpriced/mixed currency):
        // nothing was written, the cart stays exactly as it was.
        throw { status: 400, body: { error: e?.message || "Your cart cannot be ordered as it stands." } };
      }
    };

    const finishExisting = async () => {
      const rows = await prisma.order.findMany({
        where: { customerId, clientKey: clientKey! },
        select: ORDER_READ_SELECT,
        orderBy: { createdAt: "asc" },
      });
      return res.json({ orders: rows.map(toPublicOrder), replayed: true });
    };

    // Idempotent replay: same key returns the already-created batch.
    if (clientKey) {
      const prior = await prisma.order.findMany({ where: { customerId, clientKey }, select: { id: true } });
      if (prior.length > 0) return finishExisting();
    }

    // One transaction per attempt: re-read fresh, validate, create one
    // order per business, then remove EXACTLY the converted lines. The
    // delete-count guard makes concurrent conversions collapse to a single
    // winner (loser rolls back and gets a review-your-cart 409); the
    // clientKey unique constraint is the backstop for same-key retries.
    let createdIds: string[] | null = null;
    let replayed = false;
    for (let attempt = 0; attempt < 4 && !createdIds && !replayed; attempt++) {
      try {
        const out: { replay: boolean; ids: string[] } = await prisma.$transaction(
          async (tx: any) => {
            const rows = await loadLines(tx);
            const groups = toGroups(rows);
            if (clientKey) {
              const mine = await tx.order.findMany({ where: { customerId, clientKey }, select: { id: true } });
              if (mine.length > 0) return { replay: true, ids: [] as string[] };
            }
            const ids: string[] = [];
            for (const g of groups) {
              const created = await tx.order.create({
                data: {
                  orderNumber: generateOrderNumber(),
                  customerId,
                  businessOwnerId: g.ownerId,
                  status: "PENDING",
                  currency: g.currency,
                  subtotalCents: g.subtotalCents,
                  totalCents: g.subtotalCents,
                  customerNote: note,
                  clientKey,
                  items: {
                    create: g.lines.map((l) => ({
                      catalogItemId: l.catalogItemId,
                      itemName: l.itemName,
                      itemKind: l.itemKind,
                      description: l.description,
                      unitPriceCents: l.unitPriceCents,
                      currency: l.currency,
                      quantity: l.quantity,
                      lineTotalCents: l.lineTotalCents,
                      categoryName: l.categoryName,
                    })),
                  },
                },
                select: { id: true },
              });
              ids.push(created.id);
            }
            const converted = groups.flatMap((g) => g.cartLineIds);
            const del = await tx.cartItem.deleteMany({ where: { id: { in: converted } } });
            if (del.count !== converted.length) {
              throw { status: 409, body: { error: "Your cart changed during checkout. Please review it and try again." } };
            }
            return { replay: false, ids };
          },
          { timeout: 15000 }
        );
        if (out.replay) {
          replayed = true;
        } else {
          createdIds = out.ids;
        }
      } catch (e: any) {
        if (e && typeof e.status === "number") {
          return res.status(e.status).json(e.body);
        }
        if (isUniqueConflict(e)) {
          if (clientKey && uniqueTarget(e).includes("clientKey")) return finishExisting();
          continue; // orderNumber collision: regenerate and retry
        }
        throw e;
      }
    }

    if (replayed) return finishExisting();
    if (!createdIds) {
      return res.status(500).json({ error: "Could not create your order. Please try again." });
    }
    const rows = await prisma.order.findMany({
      where: { id: { in: createdIds } },
      select: ORDER_READ_SELECT,
      orderBy: { createdAt: "asc" },
    });
    const created = rows.map(toPublicOrder);
    // Stage 18: one event per new order for its business owner, AFTER the
    // authoritative write committed. Replayed (idempotent) conversions
    // return earlier and never reach here, so no duplicate events.
    for (const o of created as any[]) {
      try {
        await recordTransactionEvent(prisma, {
          kind: "ORDER_CREATED",
          entityType: "order",
          entityId: o.id,
          recipientId: o.business?.userId,
          ...orderCreatedCopy({
            orderNumber: o.orderNumber,
            status: o.status,
            totalCents: o.totalCents,
            currency: o.currency,
            itemCount: o.itemCount,
            businessName: null,
            customerName: o.customer?.username ?? null,
          }),
        });
      } catch (e: any) {
        console.error("tx event failed:", { kind: "ORDER_CREATED", orderId: o?.id });
      }
    }
    return res.status(201).json({ orders: created });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
