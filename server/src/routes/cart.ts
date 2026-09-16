import { Router, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate, AuthRequest } from "../middleware/auth";
import {
  validateQuantity,
  mergeQuantity,
  buildCartDto,
  emptyCartDto,
  findOwnedCartItem,
} from "../lib/cart";

const router = Router();
const prisma: any = new PrismaClient();

// Bounded owner-identity join for cart lines (no per-line queries,
// no private user fields).
const LINE_INCLUDE = {
  include: {
    catalogItem: {
      include: {
        category: { select: { id: true, name: true } },
        owner: {
          select: {
            id: true,
            username: true,
            avatar: true,
            isVerified: true,
            businessProfile: { select: { businessName: true } },
          },
        },
      },
    },
  },
  orderBy: { createdAt: "asc" as const },
};

function toLineInput(line: any) {
  const item = line.catalogItem || null;
  return {
    id: line.id,
    quantity: line.quantity,
    item: item
      ? {
          id: item.id,
          kind: item.kind,
          name: item.name,
          price: item.price,
          currency: item.currency,
          imageUrl: item.imageUrl,
          isPublished: item.isPublished,
          category: item.category || null,
          owner: item.owner
            ? {
                userId: item.owner.id,
                businessName: item.owner.businessProfile?.businessName ?? null,
                username: item.owner.username ?? null,
                avatar: item.owner.avatar ?? null,
                isVerified: !!item.owner.isVerified,
              }
            : null,
        }
      : null,
  };
}

async function readCartDto(userId: string) {
  const cart = await prisma.cart.findUnique({
    where: { userId },
    include: { items: LINE_INCLUDE },
  });
  if (!cart) return emptyCartDto();
  return buildCartDto(
    cart.id,
    cart.items.map(toLineInput)
  );
}

// ─── Read: idempotent, never creates rows ───

router.get("/", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    return res.json(await readCartDto(req.userId!));
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Add: published items only, resolved server-side ───

router.post("/items", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { catalogItemId, quantity } = req.body as { catalogItemId?: unknown; quantity?: unknown };
    if (typeof catalogItemId !== "string" || catalogItemId.trim().length === 0) {
      return res.status(400).json({ error: "Invalid item" });
    }
    const qty = validateQuantity(quantity === undefined ? 1 : quantity);
    if (!qty.ok) return res.status(400).json({ error: qty.error });
    // Server-resolved eligibility: existence + published state come from
    // the database, never from client claims (no price/name accepted).
    const item = await prisma.catalogItem.findUnique({
      where: { id: catalogItemId },
      select: { id: true, isPublished: true },
    });
    if (!item) return res.status(404).json({ error: "Item not found" });
    if (!item.isPublished) return res.status(400).json({ error: "This item is no longer available" });

    let cart = await prisma.cart.findUnique({ where: { userId: req.userId! } });
    if (!cart) cart = await prisma.cart.create({ data: { userId: req.userId! } });
    const existing = await prisma.cartItem.findFirst({
      where: { cartId: cart.id, catalogItemId: item.id },
    });
    const nextQty = mergeQuantity(existing ? existing.quantity : null, qty.value!);
    if (existing) {
      await prisma.cartItem.update({ where: { id: existing.id }, data: { quantity: nextQty } });
    } else {
      await prisma.cartItem.create({
        data: { cartId: cart.id, catalogItemId: item.id, quantity: nextQty },
      });
    }
    return res.status(201).json(await readCartDto(req.userId!));
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Update quantity (owner-scoped line) ───

router.patch("/items/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const qty = validateQuantity((req.body as any)?.quantity);
    if (!qty.ok) return res.status(400).json({ error: qty.error });
    const line = await findOwnedCartItem(prisma, req.params.id, req.userId!);
    if (!line) return res.status(404).json({ error: "Cart item not found" });
    await prisma.cartItem.update({ where: { id: req.params.id }, data: { quantity: qty.value! } });
    return res.json(await readCartDto(req.userId!));
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Remove line (owner-scoped) ───

router.delete("/items/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const line = await findOwnedCartItem(prisma, req.params.id, req.userId!);
    if (!line) return res.status(404).json({ error: "Cart item not found" });
    await prisma.cartItem.delete({ where: { id: req.params.id } });
    return res.json(await readCartDto(req.userId!));
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Clear (idempotent, own cart only) ───

router.delete("/", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    await prisma.cartItem.deleteMany({ where: { cart: { userId: req.userId! } } });
    return res.json(await readCartDto(req.userId!));
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
