import { Router, Response } from "express";
import fs from "fs";
import { PrismaClient } from "@prisma/client";
import { authenticate, AuthRequest } from "../middleware/auth";
import { getUploadedFileUrl, upload } from "../middleware/upload";
import { toPublicBusiness } from "../lib/business";
import {
  CATALOG_LIMITS,
  validateCategoryInput,
  validateItemInput,
  requireOwnerProfile,
  findOwnedCategory,
  findOwnedItem,
  publishedItemsWhere,
  toPublicCategory,
  toPublicItem,
  isUniqueConflict,
  priceInputToCents,
} from "../lib/catalog";

const router = Router();
const prisma: any = new PrismaClient();

const CATEGORY_PUBLIC_SELECT = {
  id: true,
  name: true,
  description: true,
} as const;

const ITEM_PUBLIC_SELECT = {
  id: true,
  kind: true,
  name: true,
  description: true,
  price: true,
  priceCents: true,
  currency: true,
  durationMinutes: true,
  imageUrl: true,
  updatedAt: true,
  category: { select: { id: true, name: true } },
} as const;

const ITEM_MANAGE_SELECT = {
  ...ITEM_PUBLIC_SELECT,
  ownerId: true,
  categoryId: true,
  isPublished: true,
  position: true,
  createdAt: true,
} as const;

const itemOrder = [{ position: "asc" as const }, { updatedAt: "desc" as const }];
const categoryOrder = [{ position: "asc" as const }, { name: "asc" as const }];

/** Owner gate for every management route: caller must own a profile. */
async function assertOwner(req: AuthRequest, res: Response): Promise<boolean> {
  const ok = await requireOwnerProfile(prisma, req.userId!).catch(() => false);
  if (!ok) {
    res.status(404).json({ error: "Set up your business profile first" });
    return false;
  }
  return true;
}

// ─── Owner management: categories ───
// NOTE: /manage/* is registered before /:userId below so "manage" can
// never match the owner-id parameter.

router.get("/manage/categories", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (!(await assertOwner(req, res))) return;
    const rows = await prisma.catalogCategory.findMany({
      where: { ownerId: req.userId! },
      orderBy: categoryOrder,
      take: CATALOG_LIMITS.publicCategoriesTake,
    });
    return res.json(rows);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post("/manage/categories", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (!(await assertOwner(req, res))) return;
    const parsed = validateCategoryInput(req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const count = await prisma.catalogCategory.count({ where: { ownerId: req.userId! } });
    if (count >= CATALOG_LIMITS.maxCategoriesPerOwner) {
      return res.status(400).json({ error: "Category limit reached" });
    }
    try {
      const row = await prisma.catalogCategory.create({
        data: { ownerId: req.userId!, ...parsed.value! },
      });
      return res.status(201).json(row);
    } catch (err: any) {
      if (isUniqueConflict(err)) return res.status(409).json({ error: "You already have a category with this name" });
      throw err;
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.patch("/manage/categories/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (!(await assertOwner(req, res))) return;
    const existing = await findOwnedCategory(prisma, req.params.id, req.userId!);
    if (!existing) return res.status(404).json({ error: "Category not found" });
    const parsed = validateCategoryInput(req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    try {
      const row = await prisma.catalogCategory.update({
        where: { id: req.params.id },
        data: { ...parsed.value! },
      });
      return res.json(row);
    } catch (err: any) {
      if (isUniqueConflict(err)) return res.status(409).json({ error: "You already have a category with this name" });
      throw err;
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.delete("/manage/categories/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (!(await assertOwner(req, res))) return;
    const existing = await findOwnedCategory(prisma, req.params.id, req.userId!);
    if (!existing) return res.status(404).json({ error: "Category not found" });
    // Items survive as Uncategorized (FK SetNull) — deletion never destroys items.
    await prisma.catalogCategory.delete({ where: { id: req.params.id } });
    return res.json({ ok: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Owner management: items ───

router.get("/manage/items", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (!(await assertOwner(req, res))) return;
    const rows = await prisma.catalogItem.findMany({
      where: { ownerId: req.userId! },
      select: ITEM_MANAGE_SELECT,
      orderBy: itemOrder,
      take: CATALOG_LIMITS.publicItemsTake,
    });
    return res.json(rows);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post("/manage/items", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (!(await assertOwner(req, res))) return;
    const parsed = validateItemInput(req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const value = parsed.value!;
    if (value.categoryId) {
      const cat = await findOwnedCategory(prisma, value.categoryId, req.userId!);
      if (!cat) return res.status(400).json({ error: "Invalid category" });
    }
    const count = await prisma.catalogItem.count({ where: { ownerId: req.userId! } });
    if (count >= CATALOG_LIMITS.maxItemsPerOwner) {
      return res.status(400).json({ error: "Item limit reached" });
    }
    // Dual-write: canonical priceCents alongside the legacy Float mirror.
    const row = await prisma.catalogItem.create({
      data: { ownerId: req.userId!, ...value, priceCents: priceInputToCents((value as any).price) },
      select: ITEM_MANAGE_SELECT,
    });
    return res.status(201).json(row);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.patch("/manage/items/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (!(await assertOwner(req, res))) return;
    const existing = await findOwnedItem(prisma, req.params.id, req.userId!);
    if (!existing) return res.status(404).json({ error: "Item not found" });
    const parsed = validateItemInput(req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const value = parsed.value!;
    if (value.categoryId) {
      const cat = await findOwnedCategory(prisma, value.categoryId, req.userId!);
      if (!cat) return res.status(400).json({ error: "Invalid category" });
    }
    const row = await prisma.catalogItem.update({
      where: { id: req.params.id },
      data: { ...value, priceCents: priceInputToCents((value as any).price) },
      select: ITEM_MANAGE_SELECT,
    });
    return res.json(row);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.delete("/manage/items/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (!(await assertOwner(req, res))) return;
    const existing = await findOwnedItem(prisma, req.params.id, req.userId!);
    if (!existing) return res.status(404).json({ error: "Item not found" });
    await prisma.catalogItem.delete({ where: { id: req.params.id } });
    return res.json({ ok: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Item image: reuses the existing upload pipeline (multer + MIME/size
// discipline + /uploads serving). Images only — anything else is deleted
// and rejected. Items stay fully usable without an image.
router.post("/manage/items/:id/image", authenticate, upload.single("image"), async (req: AuthRequest, res: Response) => {
  try {
    if (!(await assertOwner(req, res))) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return;
    }
    const existing = await findOwnedItem(prisma, req.params.id, req.userId!);
    if (!existing) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(404).json({ error: "Item not found" });
    }
    if (!req.file || !req.file.mimetype.startsWith("image/")) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(400).json({ error: "An image file is required" });
    }
    const row = await prisma.catalogItem.update({
      where: { id: req.params.id },
      data: { imageUrl: getUploadedFileUrl(req.file) },
      select: ITEM_MANAGE_SELECT,
    });
    return res.json(row);
  } catch (err: any) {
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(500).json({ error: err.message });
  }
});

// ─── Public catalog (published rows only, public fields only) ───

router.get("/:userId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const profile = await prisma.businessProfile.findUnique({
      where: { userId: req.params.userId },
      select: {
        userId: true,
        businessName: true,
        category: true,
        description: true,
        hours: true,
        address: true,
        website: true,
        updatedAt: true,
        user: { select: { username: true, avatar: true, isVerified: true } },
      },
    });
    if (!profile) return res.status(404).json({ error: "Business not found" });
    const [categories, items] = await Promise.all([
      prisma.catalogCategory.findMany({
        where: { ownerId: req.params.userId },
        select: CATEGORY_PUBLIC_SELECT,
        orderBy: categoryOrder,
        take: CATALOG_LIMITS.publicCategoriesTake,
      }),
      prisma.catalogItem.findMany({
        where: publishedItemsWhere(req.params.userId),
        select: ITEM_PUBLIC_SELECT,
        orderBy: itemOrder,
        take: CATALOG_LIMITS.publicItemsTake,
      }),
    ]);
    return res.json({
      business: toPublicBusiness(profile),
      categories: categories.map(toPublicCategory),
      items: items.map(toPublicItem),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.get("/:userId/items/:itemId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const item = await prisma.catalogItem.findFirst({
      where: { id: req.params.itemId, ...publishedItemsWhere(req.params.userId) },
      select: ITEM_PUBLIC_SELECT,
    });
    if (!item) return res.status(404).json({ error: "Item not found" });
    return res.json(toPublicItem(item));
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
