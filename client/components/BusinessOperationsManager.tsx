"use client";

import { useCallback, useEffect, useState } from "react";
import { businessOperationsApi } from "@/lib/api";

const input = "w-full rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-sm text-white outline-none focus:border-green-500";
const button = "rounded-lg bg-green-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50";

export default function BusinessOperationsManager() {
  const [inventory, setInventory] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [editing, setEditing] = useState<any>(null);
  const [customerEdit, setCustomerEdit] = useState<any>(null);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [stock, crm] = await Promise.all([
        businessOperationsApi.inventory(), businessOperationsApi.customers(),
      ]);
      setInventory(Array.isArray(stock?.items) ? stock.items : []);
      setCustomers(Array.isArray(crm) ? crm : []);
    } catch (e: any) { setError(e?.message || "Could not load business operations"); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const saveStock = async () => {
    if (!editing || saving) return;
    setSaving(editing.id);
    try {
      await businessOperationsApi.updateInventory(editing.id, {
        trackInventory: true,
        stockQuantity: Number(editing.stockQuantity),
        lowStockThreshold: Number(editing.lowStockThreshold),
        sku: editing.sku || null,
      });
      setEditing(null); await refresh();
    } catch (e: any) { setError(e?.message || "Could not save stock"); }
    finally { setSaving(null); }
  };

  const adjust = async (item: any, adjustment: number) => {
    setSaving(item.id); setError("");
    try {
      await businessOperationsApi.updateInventory(item.id, {
        trackInventory: true, adjustment, reason: "MANUAL_ADJUSTMENT",
      });
      await refresh();
    } catch (e: any) { setError(e?.message || "Stock adjustment failed"); }
    finally { setSaving(null); }
  };

  const saveCustomer = async () => {
    if (!customerEdit || saving) return;
    setSaving(customerEdit.id);
    try {
      await businessOperationsApi.updateCustomer(customerEdit.id, {
        notes: customerEdit.notes || "",
        tags: String(customerEdit.tagsText || "").split(",").map((x: string) => x.trim()).filter(Boolean),
        lastContactAt: customerEdit.lastContactAt || null,
      });
      setCustomerEdit(null); await refresh();
    } catch (e: any) { setError(e?.message || "Could not save customer record"); }
    finally { setSaving(null); }
  };

  if (loading) return <div className="py-5 text-center text-xs text-gray-500">Loading inventory and customer records…</div>;

  return (
    <div className="space-y-6">
      {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">{error}</p>}
      <section className="space-y-3">
        <div>
          <h4 className="text-sm font-semibold text-white">Inventory control</h4>
          <p className="mt-1 text-xs text-gray-500">Track stock, set low-stock thresholds and record manual adjustments. Items without tracking stay unchanged.</p>
        </div>
        {inventory.length === 0 ? <p className="text-xs text-gray-500">No tracked inventory yet. Enable tracking on a product below.</p> : inventory.map(item => (
          <div key={item.id} className="rounded-xl border border-gray-800 bg-gray-900/70 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0"><p className="truncate text-sm font-medium text-white">{item.name}</p><p className="text-[11px] text-gray-500">{item.sku || "No SKU"} · threshold {item.lowStockThreshold}</p></div>
              <span className={`rounded-full px-2 py-1 text-xs ${item.stockQuantity <= item.lowStockThreshold ? "bg-amber-500/15 text-amber-300" : "bg-emerald-500/15 text-emerald-300"}`}>{item.stockQuantity} in stock</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="rounded-lg border border-gray-700 px-3 py-1.5 text-xs text-white disabled:opacity-40" disabled={saving === item.id || item.stockQuantity <= 0} onClick={() => adjust(item, -1)}>−1</button>
              <button className="rounded-lg border border-gray-700 px-3 py-1.5 text-xs text-white disabled:opacity-40" disabled={saving === item.id} onClick={() => adjust(item, 1)}>+1</button>
              <button className="rounded-lg border border-gray-700 px-3 py-1.5 text-xs text-gray-300" onClick={() => setEditing({ ...item })}>Edit stock settings</button>
            </div>
          </div>
        ))}
        <details className="rounded-xl border border-gray-800 p-3">
          <summary className="cursor-pointer text-xs font-medium text-green-300">Enable inventory tracking for a catalog item</summary>
          <div className="mt-3 space-y-2">
            <select className={input} id="inventory-item-select" defaultValue=""><option value="">Choose item…</option></select>
            <p className="text-[11px] text-gray-500">This quick panel lists already tracked items. Enable tracking for new products from the catalog editor; the next catalog update will expose them here.</p>
          </div>
        </details>
      </section>

      {editing && <div className="space-y-2 rounded-xl border border-green-500/30 bg-green-500/5 p-3">
        <p className="text-xs font-semibold text-white">Stock settings · {editing.name}</p>
        <input className={input} aria-label="SKU" placeholder="SKU" value={editing.sku || ""} onChange={e => setEditing({ ...editing, sku: e.target.value })} />
        <input className={input} aria-label="Stock quantity" type="number" min="0" value={editing.stockQuantity ?? 0} onChange={e => setEditing({ ...editing, stockQuantity: e.target.value })} />
        <input className={input} aria-label="Low stock threshold" type="number" min="0" value={editing.lowStockThreshold} onChange={e => setEditing({ ...editing, lowStockThreshold: e.target.value })} />
        <div className="flex gap-2"><button className={button} disabled={saving === editing.id} onClick={saveStock}>Save</button><button className="rounded-lg border border-gray-700 px-3 py-2 text-xs text-gray-300" onClick={() => setEditing(null)}>Cancel</button></div>
      </div>}

      <section className="space-y-3 border-t border-gray-800 pt-5">
        <div><h4 className="text-sm font-semibold text-white">Customer relationship manager</h4><p className="mt-1 text-xs text-gray-500">Customers are added from completed orders and bookings. Notes and tags are private to your business.</p></div>
        {customers.length === 0 ? <p className="text-xs text-gray-500">Customers will appear here after they place an order or booking.</p> : customers.map(c => (
          <div key={c.id} className="rounded-xl border border-gray-800 bg-gray-900/70 p-3">
            <div className="flex items-center justify-between gap-2"><p className="text-sm font-medium text-white">@{c.username}</p><button className="text-xs text-green-300" onClick={() => setCustomerEdit({ ...c, tagsText: (c.tags || []).join(", ") })}>Edit record</button></div>
            <p className="mt-1 text-[11px] text-gray-500">{c.orderCount} orders · {c.bookingCount} bookings</p>
            {c.tags?.length > 0 && <p className="mt-2 text-[11px] text-cyan-300">{c.tags.join(" · ")}</p>}
            {c.notes && <p className="mt-2 whitespace-pre-wrap text-xs text-gray-400">{c.notes}</p>}
          </div>
        ))}
      </section>

      {customerEdit && <div className="space-y-2 rounded-xl border border-green-500/30 bg-green-500/5 p-3">
        <p className="text-xs font-semibold text-white">Customer record · @{customerEdit.username}</p>
        <textarea className={input} rows={4} maxLength={3000} placeholder="Private customer notes" value={customerEdit.notes || ""} onChange={e => setCustomerEdit({ ...customerEdit, notes: e.target.value })} />
        <input className={input} placeholder="Tags, separated by commas" value={customerEdit.tagsText || ""} onChange={e => setCustomerEdit({ ...customerEdit, tagsText: e.target.value })} />
        <div className="flex gap-2"><button className={button} disabled={saving === customerEdit.id} onClick={saveCustomer}>Save customer</button><button className="rounded-lg border border-gray-700 px-3 py-2 text-xs text-gray-300" onClick={() => setCustomerEdit(null)}>Cancel</button></div>
      </div>}
    </div>
  );
}
