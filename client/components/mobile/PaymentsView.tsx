"use client";

import { useEffect, useState } from "react";
import { Wallet, ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { paymentsApi } from "@/lib/api";
import { Skeleton } from "@/components/ui/Skeleton";
import Divider from "@/components/ui/Divider";

interface PaymentItem {
  id: string;
  amount: number;
  note?: string | null;
  direction?: "sent" | "received";
  senderId?: string;
  createdAt: string;
}

/**
 * Payments hub: balance hero + recent activity, composed from the
 * existing payments endpoints. Sending stays in-context (chat tips).
 */
export default function PaymentsView({ currentUserId }: { currentUserId?: string }) {
  const [balance, setBalance] = useState<number | null>(null);
  const [items, setItems] = useState<PaymentItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const [b, list] = await Promise.all([
          paymentsApi.balance().catch(() => null),
          paymentsApi.list().catch(() => []),
        ]);
        if (cancelled) return;
        const amount =
          typeof b === "number" ? b : Number((b as any)?.balance ?? (b as any)?.amount ?? NaN);
        setBalance(Number.isFinite(amount) ? amount : 0);
        setItems(Array.isArray(list) ? list : []);
      } catch {
        if (!cancelled) {
          setBalance(0);
          setItems([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="h-full min-h-0 overflow-y-auto overscroll-contain px-5 py-5">
      <div className="rounded-3xl p-5 bg-gradient-to-br from-brand-600 via-indigo-700 to-accent-violet/60 border border-white/10 shadow-pop relative overflow-hidden">
        <div className="absolute -top-16 -right-16 w-48 h-48 rounded-full bg-white/10 blur-3xl pointer-events-none" />
        <p className="text-caption text-white/60 uppercase tracking-wider">Balance</p>
        {loading ? (
          <div className="h-9 w-32 rounded-xl bg-white/10 animate-pulse mt-1" />
        ) : (
          <p className="text-display text-white mt-1">${Number(balance || 0).toFixed(2)}</p>
        )}
        <p className="text-body-sm text-white/50 mt-1">Tips move instantly between chats.</p>
      </div>

      <div className="mt-5">
        <Divider label="Recent activity" className="mb-3" />
        {loading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-3 p-3 rounded-2xl border border-transparent">
                <Skeleton className="w-10 h-10 rounded-full shrink-0" shimmer />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3 w-28 rounded-full" />
                  <Skeleton className="h-2 w-20 rounded-full opacity-60" />
                </div>
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <span className="w-14 h-14 rounded-full bg-white/[0.05] border border-white/10 flex items-center justify-center">
              <Wallet className="w-6 h-6 text-white/30" />
            </span>
            <p className="text-body-sm text-white/40">No payments yet. Tips you send and receive appear here.</p>
          </div>
        ) : (
          <div className="space-y-1">
            {items.map((p) => {
              const received = p.direction ? p.direction === "received" : p.senderId !== currentUserId;
              return (
                <div key={p.id} className="flex items-center gap-3 p-2.5 rounded-2xl">
                  <span
                    className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 border ${
                      received
                        ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-300"
                        : "bg-white/[0.05] border-white/10 text-white/60"
                    }`}
                  >
                    {received ? <ArrowDownLeft className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-white truncate">{p.note || (received ? "Tip received" : "Tip sent")}</p>
                    <p className="text-[11px] text-white/30">
                      {p.createdAt ? new Date(p.createdAt).toLocaleDateString() : ""}
                    </p>
                  </div>
                  <span className={`text-sm font-semibold font-mono ${received ? "text-emerald-300" : "text-white/80"}`}>
                    {received ? "+" : "-"}${Number(p.amount || 0).toFixed(2)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
