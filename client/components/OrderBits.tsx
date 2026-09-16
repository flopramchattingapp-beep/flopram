"use client";

import { Check, X } from "lucide-react";
import type { OrderLine, OrderStatus } from "@/lib/types";
import { formatCents } from "@/lib/types";

/** Text-first status pill. Color supports, text carries the meaning. */
export function StatusPill({ status }: { status: OrderStatus }) {
  const tone: Record<OrderStatus, string> = {
    PENDING: "bg-amber-500/10 border-amber-500/25 text-amber-300",
    CONFIRMED: "bg-sky-500/10 border-sky-500/25 text-sky-300",
    PROCESSING: "bg-violet-500/10 border-violet-500/25 text-violet-300",
    READY: "bg-emerald-500/10 border-emerald-500/25 text-emerald-300",
    COMPLETED: "bg-white/[0.06] border-white/15 text-ink-secondary",
    CANCELLED: "bg-red-500/10 border-red-500/25 text-red-400",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-wide ${tone[status]}`}
      aria-label={`Order status: ${status.charAt(0) + status.slice(1).toLowerCase()}`}
    >
      {status === "COMPLETED" ? (
        <Check className="w-3 h-3" aria-hidden />
      ) : status === "CANCELLED" ? (
        <X className="w-3 h-3" aria-hidden />
      ) : (
        <span aria-hidden className="w-1.5 h-1.5 rounded-full bg-current" />
      )}
      {status.charAt(0) + status.slice(1).toLowerCase()}
    </span>
  );
}

function formatDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/**
 * Honest two-point timeline: when the order was placed and where it
 * stands now (with the last-change date). No fabricated intermediate
 * events — later stages may add real history.
 */
export function OrderTimeline({ status, createdAt, updatedAt }: { status: OrderStatus; createdAt: string | null; updatedAt: string | null }) {
  const current = status.charAt(0) + status.slice(1).toLowerCase();
  return (
    <ol className="rounded-2xl bg-surface border border-line-subtle px-4 py-3 space-y-2.5" aria-label="Order timeline">
      <li className="flex items-center gap-3">
        <span aria-hidden className="w-2 h-2 rounded-full bg-emerald-400 flex-shrink-0" />
        <div className="min-w-0">
          <p className="text-body-sm font-medium text-ink-primary">Order placed</p>
          <p className="text-caption text-ink-faint">{formatDate(createdAt)}</p>
        </div>
      </li>
      <li className="flex items-center gap-3">
        <span aria-hidden className="w-2 h-2 rounded-full bg-sky-400 flex-shrink-0" />
        <div className="min-w-0">
          <p className="text-body-sm font-medium text-ink-primary">Current status: {current}</p>
          <p className="text-caption text-ink-faint">Updated {formatDate(updatedAt) || "recently"}</p>
        </div>
      </li>
    </ol>
  );
}

export function OrderLines({ lines }: { lines: OrderLine[] }) {
  return (
    <div className="rounded-2xl bg-surface border border-line-subtle overflow-hidden">
      {lines.map((l, i) => (
        <div key={l.id} className={`flex items-center gap-3 px-4 py-3 ${i > 0 ? "border-t border-white/[0.05]" : ""}`}>
          <span className="flex-1 min-w-0">
            <span className="block text-body-sm font-semibold text-ink-primary truncate">{l.name}</span>
            <span className="block text-caption text-ink-tertiary truncate mt-0.5">
              {l.kind === "SERVICE" ? "Service" : "Product"}
              {l.categoryName ? ` · ${l.categoryName}` : ""} · Qty {l.quantity}
            </span>
          </span>
          <span className="text-right flex-shrink-0">
            <span className="block text-body-sm font-semibold text-ink-primary tabular-nums">
              {formatCents(l.lineTotalCents, l.currency)}
            </span>
            <span className="block text-caption text-ink-faint tabular-nums">
              {formatCents(l.unitPriceCents, l.currency)} each
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}
