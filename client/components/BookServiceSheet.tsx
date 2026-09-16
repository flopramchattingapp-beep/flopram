"use client";

import { useEffect, useState } from "react";
import type { AvailabilitySlot, Booking, BusinessPublic, CatalogItem } from "@/lib/types";
import { formatBookingWhen, formatDuration } from "@/lib/types";
import { bookingApi } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";
import FlopramButton from "@/components/ui/FlopramButton";
import { Skeleton } from "@/components/ui/Skeleton";

interface BookServiceSheetProps {
  business: BusinessPublic;
  item: CatalogItem;
  onClose: () => void;
  onBooked: (booking: Booking) => void;
}

function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Service → time → booking. Dates are picked on a plain calendar input;
 * every slot shown comes from the server's availability endpoint, and
 * creation re-validates server-side — the client never declares a slot
 * available. On success the booking reference is shown (not the raw id).
 */
export default function BookServiceSheet({ business, item, onClose, onBooked }: BookServiceSheetProps) {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const [date, setDate] = useState(toISODate(tomorrow));
  const [slots, setSlots] = useState<AvailabilitySlot[] | null>(null);
  const [timezone, setTimezone] = useState<string>("UTC");
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Booking | null>(null);
  const { addToast } = useToast();

  useEffect(() => {
    let live = true;
    setLoading(true);
    setSlots(null);
    setSelected(null);
    setError(null);
    bookingApi
      .availability(business.userId, item.id, date)
      .then((r: any) => {
        if (!live) return;
        setSlots(Array.isArray(r?.slots) ? r.slots : []);
        setTimezone(typeof r?.timezone === "string" ? r.timezone : "UTC");
        if (!r || !Array.isArray(r?.slots)) setError("Could not load times.");
      })
      .catch((err: any) => {
        if (live) {
          setSlots([]);
          setError(err?.message || "Could not load times.");
        }
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [business.userId, item.id, date]);

  const handleBook = async () => {
    if (!selected || creating) return;
    setCreating(true);
    setError(null);
    try {
      const key = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}`;
      const res: any = await bookingApi.create(item.id, selected, note.trim() || null, key);
      const booking = (res?.booking || res) as Booking;
      if (!booking?.bookingNumber) throw new Error("Booking failed. Try again.");
      setDone(booking);
      onBooked(booking);
    } catch (err: any) {
      const msg = err?.message || "Could not create your booking. Try again.";
      setError(msg);
      addToast("Error", msg);
    } finally {
      setCreating(false);
    }
  };

  if (done) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose} role="dialog" aria-label="Booking confirmed">
        <div onClick={(e) => e.stopPropagation()} className="bg-surface-elevated border border-line-strong rounded-2xl shadow-pop w-full max-w-sm p-6 text-center">
          <p className="text-micro font-semibold tracking-[0.14em] uppercase text-emerald-400">Booking requested</p>
          <p className="text-h1 text-ink-primary mt-2 tabular-nums">{done.bookingNumber}</p>
          <p className="text-body-sm text-ink-secondary mt-2">
            {item.name} · {formatDuration(item.durationMinutes)}
          </p>
          <p className="text-body-sm text-ink-tertiary mt-1">{formatBookingWhen(done)}</p>
          <p className="text-caption text-ink-faint mt-3">
            The business will confirm your request. Track it under Bookings.
          </p>
          <div className="mt-5">
            <FlopramButton variant="accent" onClick={onClose} className="w-full min-h-[44px]">
              Done
            </FlopramButton>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60" onClick={onClose} role="dialog" aria-label={`Book ${item.name}`}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full sm:max-w-md bg-surface-elevated border-t sm:border border-line-strong rounded-t-3xl sm:rounded-3xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] max-h-[85vh] overflow-y-auto"
      >
        <div className="w-12 h-1.5 bg-white/15 rounded-full mx-auto mb-4 sm:hidden" aria-hidden />
        <h3 className="text-ink-primary font-bold text-lg">Book {item.name}</h3>
        <p className="text-body-sm text-ink-tertiary mt-0.5">
          {formatDuration(item.durationMinutes)} · Times in {timezone}
        </p>

        <label htmlFor="booking-date" className="block text-micro font-medium tracking-[0.14em] uppercase text-ink-faint mt-4 mb-1.5">
          Date
        </label>
        <input
          id="booking-date"
          type="date"
          value={date}
          min={toISODate(new Date())}
          onChange={(e) => setDate(e.target.value)}
          className="w-full min-h-[44px] px-3 bg-surface text-ink-primary rounded-xl border border-line-subtle focus:outline-none focus:border-emerald-500 text-sm"
        />

        <p className="text-micro font-medium tracking-[0.14em] uppercase text-ink-faint mt-4 mb-1.5" id="slot-label">
          Available times
        </p>
        {loading ? (
          <div className="grid grid-cols-3 gap-2" aria-label="Loading times">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-[44px] rounded-xl" />
            ))}
          </div>
        ) : slots && slots.length > 0 ? (
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-labelledby="slot-label">
            {slots.map((s) => {
              const label = new Date(s.startAt).toLocaleTimeString(undefined, {
                timeZone: timezone,
                hour: "numeric",
                minute: "2-digit",
              });
              const active = selected === s.startAt;
              return (
                <button
                  key={s.startAt}
                  role="radio"
                  aria-checked={active}
                  onClick={() => setSelected(s.startAt)}
                  className={`min-h-[44px] rounded-xl border text-sm tabular-nums transition-all active:scale-[0.98] ${
                    active
                      ? "bg-emerald-500/15 border-emerald-500/40 text-ink-primary font-semibold"
                      : "bg-surface border-line-subtle text-ink-secondary"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-body-sm text-ink-tertiary rounded-xl bg-surface border border-line-subtle px-4 py-3">
            {error || "No times available this day. Try another date."}
          </p>
        )}

        <label htmlFor="booking-note" className="block text-micro font-medium tracking-[0.14em] uppercase text-ink-faint mt-4 mb-1.5">
          Note for the business (optional)
        </label>
        <input
          id="booking-note"
          type="text"
          value={note}
          maxLength={500}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Anything they should know"
          className="w-full min-h-[44px] px-3 bg-surface text-ink-primary rounded-xl border border-line-subtle focus:outline-none focus:border-emerald-500 text-sm placeholder:text-white/30"
        />

        {error && slots && slots.length > 0 && (
          <p role="alert" className="text-body-sm text-red-400 mt-3">{error}</p>
        )}

        <div className="flex gap-3 mt-5">
          <FlopramButton variant="secondary" onClick={onClose} className="flex-1 min-h-[44px]">
            Cancel
          </FlopramButton>
          <FlopramButton variant="accent" onClick={handleBook} disabled={!selected || creating} className="flex-1 min-h-[44px]">
            {creating ? "Booking…" : "Request booking"}
          </FlopramButton>
        </div>
      </div>
    </div>
  );
}
