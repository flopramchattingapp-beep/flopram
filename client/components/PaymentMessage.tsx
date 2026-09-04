"use client";

import { CircleDollarSign, ArrowUpRight, ArrowDownLeft } from "lucide-react";

export interface PaymentRecord {
  id?: string;
  amount: number;
  note?: string | null;
  recipientName?: string | null;
  senderName?: string | null;
  createdAt?: string | null;
  direction?: "sent" | "received";
}

/**
 * Reusable payment receipt card: tip confirmations, history rows.
 */
export default function PaymentMessage({ payment }: { payment: PaymentRecord }) {
  const received = payment.direction === "received";
  return (
    <div className="rounded-xl border border-accent-gold/20 bg-accent-gold/[0.06] p-3">
      <div className="flex items-center gap-2.5">
        <span className="w-10 h-10 rounded-full bg-accent-gold/15 border border-accent-gold/25 flex items-center justify-center flex-shrink-0">
          <CircleDollarSign className="w-5 h-5 text-accent-gold" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-white text-sm font-semibold tabular-nums">
            ${Number(payment.amount).toFixed(2)}
          </p>
          <p className="text-white/40 text-[11px] truncate">
            {received ? `Received${payment.senderName ? ` from ${payment.senderName}` : ""}` : `Sent${payment.recipientName ? ` to ${payment.recipientName}` : ""}`}
            {payment.createdAt ? ` · ${new Date(payment.createdAt).toLocaleDateString()}` : ""}
          </p>
        </div>
        {received ? (
          <ArrowDownLeft className="w-4 h-4 text-emerald-400 flex-shrink-0" />
        ) : (
          <ArrowUpRight className="w-4 h-4 text-accent-gold flex-shrink-0" />
        )}
      </div>
      {payment.note && (
        <p className="mt-2 text-xs text-white/60 italic border-t border-white/[0.06] pt-2">&ldquo;{payment.note}&rdquo;</p>
      )}
    </div>
  );
}
