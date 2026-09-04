"use client";

import { useState } from "react";
import { CircleDollarSign, Loader2 } from "lucide-react";
import Modal from "./ui/Modal";
import PaymentMessage from "./PaymentMessage";
import { chatsApi } from "@/lib/api";

interface TipModalProps {
  recipientId: string;
  recipientName: string;
  onClose: () => void;
  onTipped?: () => void;
}

const PRESETS = [1, 5, 10, 25];

/**
 * In-chat tipping flow: amount presets + custom amount + optional
 * note, backed by chatsApi.tip. Shows a receipt on success.
 */
export default function TipModal({ recipientId, recipientName, onClose, onTipped }: TipModalProps) {
  const [amount, setAmount] = useState<number>(5);
  const [custom, setCustom] = useState("");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ amount: number; note?: string } | null>(null);

  const effective = custom.trim() !== "" ? Number(custom) : amount;
  const valid = Number.isFinite(effective) && effective > 0 && effective <= 10000;

  const handleSend = async () => {
    if (!valid || sending) return;
    setSending(true);
    setError(null);
    try {
      await chatsApi.tip(recipientId, effective, note.trim() || undefined);
      setReceipt({ amount: effective, note: note.trim() || undefined });
      onTipped?.();
    } catch (e: any) {
      setError(e?.message || "Tip failed. Check your balance and try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal title={`Send a tip to ${recipientName}`} subtitle="In-chat payment · settles instantly" onClose={onClose} size="sm">
      {receipt ? (
        <div className="space-y-3">
          <PaymentMessage
            payment={{ amount: receipt.amount, note: receipt.note, recipientName, createdAt: new Date().toISOString(), direction: "sent" }}
          />
          <button
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-white text-black text-sm font-medium hover:bg-white/90 transition-colors"
          >
            Done
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-center gap-2 py-2">
            <CircleDollarSign className="w-6 h-6 text-accent-gold" />
            <span className="text-3xl font-bold text-white tabular-nums">
              ${Number.isFinite(effective) && effective > 0 ? effective.toFixed(2) : "0.00"}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {PRESETS.map((p) => (
              <button
                key={p}
                onClick={() => { setAmount(p); setCustom(""); }}
                className={`py-2 rounded-xl text-sm font-medium border transition-all ${
                  custom.trim() === "" && amount === p
                    ? "bg-accent-gold/15 border-accent-gold/40 text-accent-gold"
                    : "bg-white/[0.04] border-white/10 text-white/60 hover:text-white"
                }`}
              >
                ${p}
              </button>
            ))}
          </div>
          <input
            value={custom}
            onChange={(e) => setCustom(e.target.value.replace(/[^0-9.]/g, ""))}
            placeholder="Custom amount"
            inputMode="decimal"
            className="w-full px-3 py-2.5 bg-ink-950 border border-white/10 rounded-xl text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-accent-gold/50 tabular-nums"
          />
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Add a note (optional)"
            maxLength={120}
            className="w-full px-3 py-2.5 bg-ink-950 border border-white/10 rounded-xl text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-white/25"
          />
          {error && <p className="text-red-400 text-xs">{error}</p>}
          <button
            onClick={handleSend}
            disabled={!valid || sending}
            className="w-full py-2.5 rounded-xl bg-accent-gold text-black text-sm font-semibold hover:brightness-110 disabled:opacity-40 flex items-center justify-center gap-2 transition-all"
          >
            {sending && <Loader2 className="w-4 h-4 animate-spin" />}
            {sending ? "Sending…" : `Send $${valid ? effective.toFixed(2) : "0.00"}`}
          </button>
        </div>
      )}
    </Modal>
  );
}
