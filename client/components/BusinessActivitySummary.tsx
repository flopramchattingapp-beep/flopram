"use client";

import { useEffect, useState } from "react";
import type { ActivityCounts } from "@/lib/types";
import { activityApi } from "@/lib/api";
import { Skeleton } from "@/components/ui/Skeleton";

/**
 * Owner workload at a glance: real counts from the read-only business
 * activity projection. Display only — actions live in the existing
 * order/booking queues below. Silent when there is nothing to show
 * and honest when the fetch fails (no fabricated zeroes claimed).
 */
export default function BusinessActivitySummary() {
  const [counts, setCounts] = useState<ActivityCounts | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    activityApi
      .business()
      .then((res: any) => {
        if (!live) return;
        const c = res?.counts;
        if (
          c &&
          typeof c.activeOrders === "number" &&
          typeof c.upcomingBookings === "number" &&
          typeof c.awaitingBusiness === "number"
        ) {
          setCounts(c);
        } else {
          setFailed(true);
        }
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, []);

  if (failed) return null;
  if (!counts) {
    return (
      <div className="grid grid-cols-3 gap-2" aria-label="Loading workload">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[64px] rounded-xl" shimmer />
        ))}
      </div>
    );
  }
  if (counts.activeOrders === 0 && counts.upcomingBookings === 0) return null;

  const cells = [
    { label: "Active orders", value: counts.activeOrders },
    { label: "Upcoming bookings", value: counts.upcomingBookings },
    { label: "Awaiting you", value: counts.awaitingBusiness },
  ];
  return (
    <div className="grid grid-cols-3 gap-2" aria-label="Current workload">
      {cells.map((c) => (
        <div
          key={c.label}
          className="rounded-xl bg-surface border border-line-subtle px-2 py-2.5 text-center"
        >
          <p className="text-ink-primary text-lg font-bold tabular-nums leading-none">{c.value}</p>
          <p className="text-caption text-ink-faint mt-1 leading-tight">{c.label}</p>
        </div>
      ))}
    </div>
  );
}
