"use client";

import { useState, useEffect, useRef } from "react";
import { Plus, Pencil, Trash2, ImagePlus, Eye, EyeOff, X } from "lucide-react";
import { launchApi } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";
import FlopramButton from "@/components/ui/FlopramButton";
import { Skeleton } from "@/components/ui/Skeleton";
import { resolveMediaUrl } from "@/lib/media";
import type { CatalogCategory, CatalogItem } from "@/lib/types";
import { formatCatalogPrice } from "@/lib/types";

const inputCls =
  "w-full px-3.5 py-2.5 bg-white/[0.05] text-white rounded-xl border border-white/10 focus:outline-none focus:border-cyan-300/50 transition-colors placeholder:text-white/25 text-sm";
const labelCls = "block text-[13px] font-medium text-white/60 mb-1.5";

interface ItemForm {
  id?: string;
  name: string;
  kind: "PRODUCT" | "SERVICE";
  categoryId: string;
  description: string;
  price: string;
  currency: string;
  /** Whole minutes as typed; empty means not bookable. */
  durationMinutes: string;
  isPublished: boolean;
}

/**
 * Owner catalog management: categories + items, publish control, image
 * upload through the existing pipeline. Owner-only data; destructive
 * actions confirm first. No commerce beyond display state.
 */
export default function CatalogManager() {
  const { addToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [items, setItems] = useState<(CatalogItem & { categoryId?: string | null })[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [newCat, setNewCat] = useState("");
  const [savingCat, setSavingCat] = useState(false);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState("");

  const [form, setForm] = useState<ItemForm | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [savingItem, setSavingItem] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = async () => {
    try {
      const [cats, list] = await Promise.all([
        launchApi.listCatalogCategories(),
        launchApi.listCatalogItems(),
      ]);
      if (Array.isArray(cats)) setCategories(cats);
      if (Array.isArray(list)) setItems(list);
      setError(null);
    } catch (err: any) {
      setError(err?.message || "Could not load your catalog.");
    }
  };

  useEffect(() => {
    setLoading(true);
    refresh().finally(() => setLoading(false));
  }, []);

  const handleAddCategory = async () => {
    const name = newCat.trim();
    if (!name) return;
    setSavingCat(true);
    try {
      await launchApi.createCatalogCategory({ name });
      setNewCat("");
      await refresh();
    } catch (err: any) {
      addToast("Error", err?.message || "Could not create category");
    } finally {
      setSavingCat(false);
    }
  };

  const handleRenameCategory = async (id: string) => {
    const name = editingCatName.trim();
    if (!name) return;
    try {
      await launchApi.updateCatalogCategory(id, { name });
      setEditingCatId(null);
      await refresh();
    } catch (err: any) {
      addToast("Error", err?.message || "Could not rename category");
    }
  };

  const handleDeleteCategory = async (id: string, name: string) => {
    const affected = items.filter((i) => (i as any).categoryId === id).length;
    if (!window.confirm(`Delete "${name}"?${affected > 0 ? ` ${affected} item${affected === 1 ? "" : "s"} will become Uncategorized.` : ""}`)) return;
    try {
      await launchApi.deleteCatalogCategory(id);
      await refresh();
    } catch (err: any) {
      addToast("Error", err?.message || "Could not delete category");
    }
  };

  const openNewItem = () =>
    setForm({ name: "", kind: "PRODUCT", categoryId: "", description: "", price: "", currency: "", durationMinutes: "", isPublished: false });

  const openEditItem = (item: CatalogItem & { categoryId?: string | null }) =>
    setForm({
      id: item.id,
      name: item.name,
      kind: item.kind,
      categoryId: (item as any).categoryId || item.category?.id || "",
      description: item.description || "",
      price: typeof item.price === "number" ? String(item.price) : "",
      currency: item.currency || "",
      durationMinutes: typeof item.durationMinutes === "number" ? String(item.durationMinutes) : "",
      isPublished: !!item.isPublished,
    });

  const validateForm = (f: ItemForm): string | null => {
    if (!f.name.trim()) return "Give the item a name.";
    if (f.name.trim().length > 100) return "Item name is too long (max 100).";
    if (f.kind !== "PRODUCT" && f.kind !== "SERVICE") return "Pick a valid type.";
    if (f.description.trim().length > 1000) return "Description is too long (max 1000).";
    if (f.price.trim() !== "") {
      const n = Number(f.price.trim());
      if (!Number.isFinite(n) || n < 0) return "Enter a valid price of 0 or more, or leave it empty.";
    }
    if (f.currency.trim() !== "" && !/^[A-Za-z]{3}$/.test(f.currency.trim())) {
      return "Currency must be a 3-letter code (e.g. USD), or empty.";
    }
    if (f.durationMinutes.trim() !== "") {
      const n = Number(f.durationMinutes.trim());
      if (!Number.isInteger(n) || n < 1 || n > 1440) {
        return "Duration must be 1–1440 whole minutes, or empty.";
      }
    }
    return null;
  };

  const handleSaveItem = async () => {
    if (!form || savingItem) return;
    const err = validateForm(form);
    if (err) {
      setFormError(err);
      return;
    }
    setFormError(null);
    setSavingItem(true);
    try {
      const payload: any = {
        name: form.name.trim(),
        kind: form.kind,
        description: form.description.trim() || null,
        categoryId: form.categoryId || null,
        price: form.price.trim() === "" ? null : Number(form.price.trim()),
        currency: form.currency.trim() === "" ? null : form.currency.trim().toUpperCase(),
        durationMinutes: form.durationMinutes.trim() === "" ? null : Number(form.durationMinutes.trim()),
        isPublished: form.isPublished,
      };
      const saved: any = form.id
        ? await launchApi.updateCatalogItem(form.id, payload)
        : await launchApi.createCatalogItem(payload);
      if (imageFile) {
        setUploadingImage(true);
        try {
          await launchApi.uploadCatalogItemImage(saved.id, imageFile);
        } catch (uploadErr: any) {
          addToast("Image failed", uploadErr?.message || "Item saved, but the image did not upload.");
        } finally {
          setUploadingImage(false);
          setImageFile(null);
        }
      }
      setForm(null);
      await refresh();
      addToast("Saved", form.id ? "Item updated" : "Item created");
    } catch (e: any) {
      setFormError(e?.message || "Could not save the item.");
    } finally {
      setSavingItem(false);
    }
  };

  const handleDeleteItem = async (id: string, name: string) => {
    if (!window.confirm(`Delete "${name}"? This removes it from your catalog.`)) return;
    try {
      await launchApi.deleteCatalogItem(id);
      await refresh();
    } catch (err: any) {
      addToast("Error", err?.message || "Could not delete item");
    }
  };

  const handleTogglePublished = async (item: CatalogItem & { categoryId?: string | null }) => {
    try {
      await launchApi.updateCatalogItem(item.id, {
        name: item.name,
        kind: item.kind,
        description: item.description,
        categoryId: (item as any).categoryId ?? item.category?.id ?? null,
        price: item.price,
        currency: item.currency,
        isPublished: !item.isPublished,
      });
      await refresh();
    } catch (err: any) {
      addToast("Error", err?.message || "Could not change visibility");
    }
  };

  if (loading) {
    return (
      <div className="space-y-2.5" aria-label="Loading catalog">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-16 rounded-2xl" shimmer />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-2xl bg-danger-dim border border-danger/25 px-4 py-3 text-center">
          <p className="text-body-sm text-ink-primary">{error}</p>
          <FlopramButton variant="secondary" size="sm" className="mt-2.5" onClick={() => { setLoading(true); refresh().finally(() => setLoading(false)); }}>
            Retry
          </FlopramButton>
        </div>
      )}

      {/* Categories */}
      <section aria-label="Catalog categories">
        <h4 className="text-white text-sm font-semibold">Categories</h4>
        <p className="text-gray-500 text-xs mt-0.5 mb-2.5">Organize one catalog. Deleting a category keeps its items as Uncategorized.</p>
        <div className="space-y-1.5">
          {categories.length === 0 && (
            <p className="text-gray-600 text-xs py-1">No categories yet — items will appear as Uncategorized.</p>
          )}
          {categories.map((c) => (
            <div key={c.id} className="flex items-center gap-2 rounded-xl bg-gray-900 border border-gray-800 px-3 py-2">
              {editingCatId === c.id ? (
                <>
                  <input
                    value={editingCatName}
                    onChange={(e) => setEditingCatName(e.target.value)}
                    maxLength={40}
                    autoFocus
                    aria-label="Category name"
                    className="flex-1 min-w-0 px-2.5 py-1.5 bg-gray-800 text-white rounded-lg border border-gray-700 text-sm focus:outline-none focus:border-green-500"
                  />
                  <button onClick={() => handleRenameCategory(c.id)} aria-label="Save category name" className="px-3 py-1.5 rounded-lg bg-green-600 text-white text-xs font-medium min-h-[36px]">Save</button>
                  <button onClick={() => setEditingCatId(null)} aria-label="Cancel rename" className="px-3 py-1.5 rounded-lg bg-gray-800 text-gray-300 text-xs min-h-[36px]">Cancel</button>
                </>
              ) : (
                <>
                  <span className="flex-1 min-w-0 text-white text-sm truncate">{c.name}</span>
                  <button onClick={() => { setEditingCatId(c.id); setEditingCatName(c.name); }} aria-label={`Rename ${c.name}`} className="w-9 h-9 rounded-lg bg-gray-800 text-gray-400 hover:text-white flex items-center justify-center flex-shrink-0">
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button onClick={() => handleDeleteCategory(c.id, c.name)} aria-label={`Delete ${c.name}`} className="w-9 h-9 rounded-lg bg-gray-800 text-gray-400 hover:text-red-400 flex items-center justify-center flex-shrink-0">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
        <div className="flex gap-2 mt-2.5">
          <input
            value={newCat}
            onChange={(e) => setNewCat(e.target.value)}
            placeholder="New category (e.g. Hair)"
            maxLength={40}
            aria-label="New category name"
            className="flex-1 min-w-0 px-3.5 py-2.5 bg-white/[0.05] text-white rounded-xl border border-white/10 focus:outline-none focus:border-cyan-300/50 text-sm placeholder:text-white/25"
          />
          <button onClick={handleAddCategory} disabled={savingCat || !newCat.trim()} aria-label="Add category" className="w-11 h-11 rounded-xl bg-green-600 text-white hover:bg-green-500 disabled:opacity-50 flex items-center justify-center flex-shrink-0">
            <Plus className="w-5 h-5" />
          </button>
        </div>
      </section>

      {/* Items */}
      <section aria-label="Catalog items">
        <div className="flex items-center justify-between mb-2.5">
          <div>
            <h4 className="text-white text-sm font-semibold">Items</h4>
            <p className="text-gray-500 text-xs mt-0.5">Only published items appear publicly.</p>
          </div>
          <button onClick={openNewItem} className="inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-full bg-green-600 text-white hover:bg-green-500 text-[13px] font-semibold flex-shrink-0">
            <Plus className="w-4 h-4" /> Add item
          </button>
        </div>

        {form && (
          <div className="rounded-2xl bg-surface-elevated border border-line-strong p-4 mb-3 space-y-3" role="form" aria-label={form.id ? "Edit item" : "New item"}>
            <div className="flex items-center justify-between">
              <p className="text-white text-sm font-semibold">{form.id ? "Edit item" : "New item"}</p>
              <button onClick={() => { setForm(null); setFormError(null); setImageFile(null); }} aria-label="Close item form" className="w-8 h-8 rounded-full bg-white/[0.06] flex items-center justify-center text-white/60">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label htmlFor="catalog-item-name" className={labelCls}>Name *</label>
              <input id="catalog-item-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Fade haircut" maxLength={100} className={inputCls} />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="catalog-item-kind" className={labelCls}>Type</label>
                <select id="catalog-item-kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as "PRODUCT" | "SERVICE" })} className={inputCls}>
                  <option value="PRODUCT">Product</option>
                  <option value="SERVICE">Service</option>
                </select>
              </div>
              <div>
                <label htmlFor="catalog-item-category" className={labelCls}>Category</label>
                <select id="catalog-item-category" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className={inputCls}>
                  <option value="">Uncategorized</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="catalog-item-description" className={labelCls}>Description</label>
              <textarea id="catalog-item-description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="What customers should know" rows={3} maxLength={1000} className={`${inputCls} resize-none`} />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="catalog-item-price" className={labelCls}>Price (empty = on request)</label>
                <input id="catalog-item-price" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value.replace(/[^0-9.]/g, "") })} placeholder="0.00" inputMode="decimal" className={`${inputCls} tabular-nums`} />
              </div>
              <div>
                <label htmlFor="catalog-item-currency" className={labelCls}>Currency</label>
                <input id="catalog-item-currency" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value.replace(/[^A-Za-z]/g, "").slice(0, 3) })} placeholder="USD" maxLength={3} className={`${inputCls} uppercase font-mono`} />
              </div>
            </div>
            {form.kind === "SERVICE" && (
              <div>
                <label htmlFor="catalog-item-duration" className={labelCls}>Duration in minutes (empty = not bookable)</label>
                <input id="catalog-item-duration" value={form.durationMinutes} onChange={(e) => setForm({ ...form, durationMinutes: e.target.value.replace(/[^0-9]/g, "").slice(0, 4) })} placeholder="e.g. 45" inputMode="numeric" className={`${inputCls} tabular-nums`} />
              </div>
            )}
            <div>
              <span className={labelCls} id="catalog-item-image-label">Photo (optional)</span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  aria-labelledby="catalog-item-image-label"
                  className="inline-flex items-center gap-2 px-4 min-h-[40px] rounded-xl bg-white/[0.05] border border-white/10 text-white/70 text-[13px] font-medium hover:text-white"
                >
                  <ImagePlus className="w-4 h-4" />
                  {imageFile ? imageFile.name.slice(0, 24) : "Choose photo"}
                </button>
                <input ref={fileRef} type="file" accept="image/*" className="hidden" aria-hidden tabIndex={-1}
                  onChange={(e) => setImageFile(e.target.files?.[0] || null)} />
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={form.isPublished}
              aria-label="Published"
              onClick={() => setForm({ ...form, isPublished: !form.isPublished })}
              className="flex items-center gap-2.5 min-h-[44px]"
            >
              <span className={`w-10 h-5 rounded-full relative transition-colors flex-shrink-0 ${form.isPublished ? "bg-green-600" : "bg-gray-700"}`}>
                <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-all ${form.isPublished ? "left-5" : "left-0.5"}`} />
              </span>
              <span className="text-white/70 text-[13px]">{form.isPublished ? "Published — visible publicly" : "Draft — only you see this"}</span>
            </button>
            {formError && <p className="text-red-400 text-xs" role="alert">{formError}</p>}
            <FlopramButton variant="primary" fullWidth disabled={savingItem || uploadingImage} onClick={handleSaveItem}>
              {savingItem ? "Saving…" : uploadingImage ? "Uploading photo…" : form.id ? "Save changes" : "Create item"}
            </FlopramButton>
          </div>
        )}

        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 px-4 py-8 text-center">
            <p className="text-body font-semibold text-white/70">Your catalog is empty.</p>
            <p className="text-body-sm text-white/35 mt-1">Add your first product or service above.</p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {items.map((item) => {
              const price = formatCatalogPrice(item);
              return (
                <div key={item.id} className="flex items-center gap-3 p-2.5 rounded-2xl bg-surface border border-line-subtle">
                  {item.imageUrl ? (
                    <img src={resolveMediaUrl(item.imageUrl)} alt="" loading="lazy" className="w-11 h-11 rounded-xl object-cover border border-line-subtle flex-shrink-0" />
                  ) : (
                    <span className="w-11 h-11 rounded-xl bg-surface border border-line-subtle flex items-center justify-center text-[11px] font-bold text-ink-faint flex-shrink-0">
                      {item.kind === "SERVICE" ? "SE" : "PR"}
                    </span>
                  )}
                  <button onClick={() => openEditItem(item)} aria-label={`Edit ${item.name}`} className="flex-1 min-w-0 text-left">
                    <span className="block text-body-sm font-semibold text-ink-primary truncate">{item.name}</span>
                    <span className="block text-caption text-ink-tertiary truncate mt-0.5">
                      {price || "Price on request"}
                      {item.isPublished ? " · Published" : " · Draft"}
                    </span>
                  </button>
                  <button
                    onClick={() => handleTogglePublished(item)}
                    aria-label={item.isPublished ? `Unpublish ${item.name}` : `Publish ${item.name}`}
                    aria-pressed={!!item.isPublished}
                    className={`w-10 h-10 rounded-full border flex items-center justify-center flex-shrink-0 active:scale-95 transition-all ${
                      item.isPublished ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300" : "bg-surface border-line-subtle text-ink-faint"
                    }`}
                  >
                    {item.isPublished ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                  <button
                    onClick={() => handleDeleteItem(item.id, item.name)}
                    aria-label={`Delete ${item.name}`}
                    className="w-10 h-10 rounded-full bg-surface border border-line-subtle flex items-center justify-center text-ink-faint hover:text-red-400 active:scale-95 transition-all flex-shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
