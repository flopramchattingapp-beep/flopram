"use client";

import { useEffect, useState } from "react";
import type { BusinessDayHours } from "@/lib/types";
import { businessBookingApi } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";
import FlopramButton from "@/components/ui/FlopramButton";
import { Skeleton } from "@/components/ui/Skeleton";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const DEFAULT_WEEK: BusinessDayHours[] = DAYS.map((_, dayOfWeek) => ({
  dayOfWeek,
  openMinutes: 540,
  closeMinutes: 1020,
  isClosed: dayOfWeek === 0 || dayOfWeek === 6,
}));

function toTimeInput(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function fromTimeInput(v: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(v);
  if (!m) return null;
  const minutes = Number(m[1]) * 60 + Number(m[2]);
  return minutes >= 0 && minutes <= 1440 ? minutes : null;
}

/**
 * Owner weekly schedule: one row per weekday, open/close times plus a
 * closed toggle. Saved as a full-week replace — the server validates
 * every row. Until hours exist, the business is unbookable (the client
 * says so honestly instead of implying availability).
 */
export default function BusinessHoursEditor() {
  const [week, setWeek] = useState<BusinessDayHours[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { addToast } = useToast();

  useEffect(() => {
    let live = true;
    businessBookingApi
      .getHours()
      .then((rows: any) => {
        if (!live) return;
        if (Array.isArray(rows) && rows.length === 7) {
          setWeek(
            [...rows]
              .sort((a, b) => a.dayOfWeek - b.dayOfWeek)
              .map((r) => ({
                dayOfWeek: r.dayOfWeek,
                openMinutes: r.openMinutes,
                closeMinutes: r.closeMinutes,
                isClosed: !!r.isClosed,
              }))
          );
        } else {
          setWeek(DEFAULT_WEEK);
        }
      })
      .catch(() => {
        if (live) setWeek(DEFAULT_WEEK);
      });
    return () => {
      live = false;
    };
  }, []);

  const patch = (day: number, p: Partial<BusinessDayHours>) =>
    setWeek((prev) => (prev ? prev.map((d) => (d.dayOfWeek === day ? { ...d, ...p } : d)) : prev));

  const handleSave = async () => {
    if (!week || saving) return;
    for (const d of week) {
      if (!d.isClosed && d.openMinutes >= d.closeMinutes) {
        setError(`${DAYS[d.dayOfWeek]}: opening time must be before closing time.`);
        return;
      }
    }
    setSaving(true);
    setError(null);
    try {
      await businessBookingApi.saveHours(week);
      addToast("Saved", "Your weekly hours are live.");
    } catch (err: any) {
      const msg = err?.message || "Could not save hours.";
      setError(msg);
      addToast("Error", msg);
    } finally {
      setSaving(false);
    }
  };

  if (!week) {
    return (
      <div className="space-y-2" aria-label="Loading hours">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[52px] rounded-xl" shimmer />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {week.map((d) => (
        <div
          key={d.dayOfWeek}
          className="flex items-center gap-3 rounded-xl bg-surface border border-line-subtle px-3 py-2"
        >
          <span className="w-24 flex-shrink-0 text-body-sm font-medium text-ink-primary">{DAYS[d.dayOfWeek]}</span>
          <label className="flex items-center gap-2 text-body-sm text-ink-tertiary min-h-[44px]">
            <input
              type="checkbox"
              checked={d.isClosed}
              onChange={(e) => patch(d.dayOfWeek, { isClosed: e.target.checked })}
              className="w-5 h-5 accent-emerald-500"
              aria-label={`${DAYS[d.dayOfWeek]} closed`}
            />
            Closed
          </label>
          {!d.isClosed && (
            <span className="flex items-center gap-2 flex-1 justify-end">
              <input
                type="time"
                value={toTimeInput(d.openMinutes)}
                onChange={(e) => {
                  const v = fromTimeInput(e.target.value);
                  if (v != null) patch(d.dayOfWeek, { openMinutes: v });
                }}
                aria-label={`${DAYS[d.dayOfWeek]} opens`}
                className="min-h-[44px] px-2 bg-background text-ink-primary rounded-lg border border-line-subtle text-sm"
              />
              <span className="text-ink-faint" aria-hidden>–</span>
              <input
                type="time"
                value={toTimeInput(d.closeMinutes)}
                onChange={(e) => {
                  const v = fromTimeInput(e.target.value);
                  if (v != null) patch(d.dayOfWeek, { closeMinutes: v });
                }}
                aria-label={`${DAYS[d.dayOfWeek]} closes`}
                className="min-h-[44px] px-2 bg-background text-ink-primary rounded-lg border border-line-subtle text-sm"
              />
            </span>
          )}
        </div>
      ))}
      {error && (
        <p className="rounded-xl bg-danger-dim border border-danger/25 px-3 py-2 text-caption text-ink-primary">{error}</p>
      )}
      <FlopramButton variant="accent" onClick={handleSave} disabled={saving} className="w-full min-h-[44px]">
        {saving ? "Saving…" : "Save weekly hours"}
      </FlopramButton>
    </div>
  );
}
