"use client";

import { useEffect, useRef, useState } from "react";
import { formatCents, formatDateTime } from "@/lib/types";
import { orderPaymentApi } from "@/lib/api";
import FlopramButton from "@/components/ui/FlopramButton";
import { Skeleton } from "@/components/ui/Skeleton";

interface Attempt {
  id: string;
  orderId: string;
  amountCents: number | null;
  currency: string | null;
  status: string;
  provider: string | null;
  providerReference: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  completedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

interface OrderPaymentSectionProps {
  orderId: string;
  orderStatus: string;
  totalCents: number;
  currency: string | null;
  /** Shown for context only (server-derived by the caller, never trusted). */
  orderNumber?: string | null;
  businessName?: string | null;
}

const TERMINAL_FAILED = ["FAILED", "CANCELLED", "EXPIRED"] as const;
const ORDER_TERMINAL = ["COMPLETED", "CANCELLED"] as const;

function newKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
}

function statusLabel(status: string): string {
  switch (status) {
    case "SUCCEEDED":
      return "Succeeded";
    case "PENDING":
      return "Pending";
    case "INITIATED":
      return "Started";
    case "FAILED":
      return "Failed";
    case "CANCELLED":
      return "Cancelled";
    case "EXPIRED":
      return "Expired";
    default:
      return "Not started";
  }
}

/**
 * Customer payment experience for one order (Stage 16). Every amount,
 * currency, and eligibility bit comes from the server: the client sends
 * only the order id plus an idempotency key. States render exactly what
 * the authoritative PaymentAttempt domain reports — success is shown
 * only on SUCCEEDED, and the Pay action never appears on SUCCEEDED or
 * PENDING (no duplicate payments from this UI).
 */
export default function OrderPaymentSection({ orderId, orderStatus, totalCents, currency, orderNumber, businessName }: OrderPaymentSectionProps) {
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [payable, setPayable] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [nextActionUrl, setNextActionUrl] = useState<string | null>(null);
  const busyRef = useRef(false);

  const refresh = async (): Promise<Attempt | null> => {
    const res: any = await orderPaymentApi.get(orderId);
    const next = (res?.attempt || null) as Attempt | null;
    setAttempt(next);
    setPayable(typeof res?.payable === "boolean" ? res.payable : null);
    return next;
  };

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError(null);
    refresh()
      .catch(() => {
        if (live) setError("Could not load payment status.");
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  /** Explicit refresh: best-effort server re-verify, then authoritative read. */
  const checkForUpdates = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      if (attempt?.providerReference && attempt?.id) {
        try {
          await orderPaymentApi.verify(orderId, attempt.id);
        } catch {
          // Verification is best-effort (provider may be unreachable);
          // the authoritative read below is what we render.
        }
      }
      await refresh();
    } catch {
      setError("Could not refresh payment status.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  /** One user tap = one fresh key. In-flight double taps are dropped. */
  const initiate = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    setUnavailable(null);
    setNextActionUrl(null);
    try {
      const res: any = await orderPaymentApi.create(orderId, newKey());
      const next = (res?.attempt || null) as Attempt | null;
      if (next) setAttempt(next);
      const action = res?.nextAction;
      if (action && action.type === "redirect" && typeof action.url === "string" && action.url) {
        setNextActionUrl(action.url);
      }
      if (!next) await refresh();
    } catch (err: any) {
      const code = (err as any)?.code;
      const message = String(err?.message || "");
      if (code === "provider_unconfigured" || /not enabled yet/i.test(message)) {
        // Fail closed with NO row written server-side: nothing to retry
        // against until a provider is configured. Honest + safe.
        setUnavailable(err?.message || "Payment is currently unavailable.");
      } else if (code === "already_paid" || code === "payment_in_progress") {
        // Server settled the race for us (duplicate blocked / in-flight
        // attempt returned): refresh silently — the fresh authoritative
        // state explains itself, no error banner needed.
        try {
          await refresh();
        } catch {
          setError("Could not refresh payment status.");
        }
      } else if (/not be paid|no longer/i.test(message)) {
        // Order moved out of payable state — re-read authority.
        try {
          await refresh();
        } catch {
          /* keep existing state on refresh failure */
        }
        setError(message || "This order can't be paid in its current state.");
      } else {
        // Unknown outcome (timeout, network): fetch authoritative state
        // BEFORE allowing another attempt — never assume success.
        try {
          await refresh();
        } catch {
          /* keep existing state on refresh failure */
        }
        setError(message || "Payment could not start. Check status before retrying.");
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const amountLine = (a: Attempt): string => {
    if (typeof a.amountCents === "number") return formatCents(a.amountCents, a.currency);
    return formatCents(totalCents, currency);
  };

  /**
   * Audit trail lines from persisted attempt timestamps (Stage 17). Every
   * value comes from the authoritative DTO — missing values render
   * nothing, never a fabricated time. Provider/reference render only
   * because the safe DTO already exposes them; secrets never exist here.
   */
  const auditLines = (a: Attempt) => {
    const lines: { label: string; value: string; breakAll?: boolean }[] = [];
    const started = formatDateTime(a.createdAt);
    if (started) lines.push({ label: "Started", value: started });
    const updated = formatDateTime(a.updatedAt);
    if (updated && updated !== started) lines.push({ label: "Updated", value: updated });
    if (a.provider && a.provider !== "none") lines.push({ label: "Via", value: a.provider });
    if (a.providerReference) lines.push({ label: "Reference", value: a.providerReference, breakAll: true });
    return lines;
  };

  const renderAudit = (a: Attempt) => {
    const lines = auditLines(a);
    if (lines.length === 0) return null;
    return (
      <dl className="mt-2 space-y-1">
        {lines.map((l) => (
          <div key={l.label} className="flex items-baseline gap-2 text-caption">
            <dt className="text-ink-faint flex-shrink-0 w-20">{l.label}</dt>
            <dd className={`text-ink-tertiary tabular-nums min-w-0 ${l.breakAll ? "break-all" : "truncate"}`}>{l.value}</dd>
          </div>
        ))}
      </dl>
    );
  };

  const orderLive = orderStatus === "PENDING" || orderStatus === "CONFIRMED";
  const orderTerminal = ORDER_TERMINAL.includes(orderStatus as (typeof ORDER_TERMINAL)[number]);

  const body = (() => {
    if (loading) {
      return (
        <div className="space-y-2" aria-label="Loading payment status">
          <Skeleton className="h-5 rounded-lg" shimmer />
          <Skeleton className="h-11 rounded-xl" shimmer />
        </div>
      );
    }
    if (attempt?.status === "SUCCEEDED") {
      const completed = formatDateTime(attempt.completedAt);
      return (
        <div>
          <p className="text-body font-bold text-emerald-400 tabular-nums">Paid · {amountLine(attempt)}</p>
          <p className="text-caption text-ink-faint mt-1">
            Payment succeeded{completed ? ` on ${completed}` : ""}. This order is paid — no further payment is needed.
          </p>
          {renderAudit(attempt)}
        </div>
      );
    }
    if (attempt && (attempt.status === "PENDING" || attempt.status === "INITIATED")) {
      return (
        <div>
          <p className="text-body-sm font-semibold text-amber-300">
            Payment {statusLabel(attempt.status).toLowerCase()} · <span className="tabular-nums">{amountLine(attempt)}</span>
          </p>
          <p className="text-caption text-ink-faint mt-1">
            Waiting on the payment provider. No money moves until it confirms.
          </p>
          {renderAudit(attempt)}
          <FlopramButton variant="secondary" size="sm" className="mt-3 min-h-[44px]" disabled={busy} onClick={checkForUpdates}>
            {busy ? "Checking…" : "Check for updates"}
          </FlopramButton>
        </div>
      );
    }
    if (attempt && (TERMINAL_FAILED as readonly string[]).includes(attempt.status)) {
      return (
        <div>
          <p className="text-body-sm font-semibold text-red-400">
            Payment {statusLabel(attempt.status).toLowerCase()} · <span className="tabular-nums">{amountLine(attempt)}</span>
          </p>
          {attempt.failureMessage && (
            <p className="text-caption text-ink-tertiary mt-1">{attempt.failureMessage}</p>
          )}
          {renderAudit(attempt)}
          {orderLive ? (
            <FlopramButton variant="accent" size="sm" className="mt-3 min-h-[44px]" disabled={busy} onClick={initiate}>
              {busy ? "Starting…" : "Try again"}
            </FlopramButton>
          ) : (
            <p className="text-caption text-ink-faint mt-2">This order can no longer be paid.</p>
          )}
        </div>
      );
    }
    // No attempt yet.
    if (unavailable) {
      return (
        <div>
          <p className="text-body-sm font-semibold text-ink-primary">Payment currently unavailable</p>
          <p className="text-caption text-ink-faint mt-1">{unavailable}</p>
          <FlopramButton variant="secondary" size="sm" className="mt-3 min-h-[44px]" disabled={busy} onClick={async () => { setUnavailable(null); await checkForUpdates(); }}>
            Check again
          </FlopramButton>
        </div>
      );
    }
    if (payable) {
      return (
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-body-sm text-ink-secondary">Due</span>
            <span className="text-body font-bold text-ink-primary tabular-nums">
              {formatCents(totalCents, currency)}
            </span>
          </div>
          <p className="text-caption text-ink-faint mt-1">Not started. The business is paid only after the provider confirms.</p>
          <FlopramButton variant="accent" fullWidth className="mt-3 min-h-[44px]" disabled={busy} onClick={initiate}>
            {busy ? "Starting payment…" : `Pay ${formatCents(totalCents, currency)}`}
          </FlopramButton>
        </div>
      );
    }
    if (orderTerminal) {
      return <p className="text-body-sm text-ink-tertiary">This order can no longer be paid.</p>;
    }
    return (
      <div>
        <p className="text-body-sm font-semibold text-ink-primary">Payment currently unavailable</p>
        <p className="text-caption text-ink-faint mt-1">This order is not payable right now. You will not be charged.</p>
      </div>
    );
  })();

  return (
    <section aria-label="Payment" className="rounded-2xl bg-surface-elevated border border-line-strong p-4">
      <h3 className="text-micro font-semibold tracking-[0.14em] uppercase text-ink-faint mb-2">Payment</h3>
      {(orderNumber || businessName) && (
        <p className="text-caption text-ink-faint tabular-nums truncate mb-2">
          {[orderNumber, businessName].filter(Boolean).join(" · ")}
        </p>
      )}
      {body}
      {nextActionUrl && (
        <a
          href={nextActionUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-white px-4 text-sm font-semibold text-black"
        >
          Continue to pay
        </a>
      )}
      {error && (
        <p role="alert" className="text-body-sm text-red-400 mt-3">{error}</p>
      )}
    </section>
  );
}
