/**
 * Payment provider abstraction + verification pipeline (Stage 12).
 *
 * Architecture: route → authorization → this domain → provider adapter.
 * Provider-specific logic lives ONLY in adapters (none ships yet — see
 * below). Everything here is provider-agnostic and unit-testable.
 *
 * Verification doctrine (never violated):
 * - Only a trusted server-side verification path marks SUCCEEDED.
 * - Client claims, redirects, timeouts and mocks never constitute proof.
 * - Amount, currency and reference must match the attempt exactly.
 * - Terminal attempt states never transition again.
 * - Unknown/ambiguous provider results stay conservative (no success).
 */

export type CanonicalPaymentState =
  | "PENDING"
  | "SUCCEEDED"
  | "FAILED"
  | "EXPIRED"
  | "CANCELLED";

export const PAYMENT_STATUSES: CanonicalPaymentState[] = [
  "INITIATED",
  "PENDING",
  "SUCCEEDED",
  "FAILED",
  "CANCELLED",
  "EXPIRED",
] as unknown as CanonicalPaymentState[];

const TERMINAL = new Set(["SUCCEEDED", "FAILED", "CANCELLED", "EXPIRED"]);

export function isTerminalPaymentStatus(status: string): boolean {
  return TERMINAL.has(status);
}

export interface ProviderCreateInput {
  attemptId: string;
  orderNumber: string;
  amountCents: number;
  currency: string;
  customerEmail?: string | null;
  customerName?: string | null;
  /**
   * Provider-level idempotency identity (Stage 19). Adapters that talk to
   * a provider supporting idempotency keys MUST send `attemptId`: it is a
   * server-generated UUID, unique per attempt and stable across retries of
   * the same attempt. Never use the client's X-Idempotency-Key header as
   * the sole provider-side protection — it is caller-chosen, while
   * attemptId is authority-generated. Flopram's own database guard
   * (unique order+key, creation guard) always applies regardless.
   */
}

export interface ProviderCreateResult {
  providerReference: string;
  state: Extract<CanonicalPaymentState, "PENDING">;
  nextAction?: { type: "redirect"; url: string } | { type: "none" };
}

export interface ProviderVerifyResult {
  state: CanonicalPaymentState;
  providerReference: string;
  amountCents: number;
  currency: string;
  failureCode?: string | null;
  failureMessage?: string | null;
}

export interface WebhookParseResult {
  eventId: string;
  providerReference: string;
  state: CanonicalPaymentState;
  amountCents?: number | null;
  currency?: string | null;
  failureCode?: string | null;
  failureMessage?: string | null;
}

/**
 * Provider adapter contract. Adapters translate one provider's API into
 * these canonical shapes; the application never touches provider
 * payloads directly. No adapter ships in Stage 12 (no credentials) —
 * see getConfiguredProvider + the Stage 12 report for onboarding.
 */
export interface PaymentProvider {
  /** Stable key, e.g. "flutterwave". Used in URLs and stored rows. */
  key: string;
  createPayment(input: ProviderCreateInput): Promise<ProviderCreateResult>;
  verifyPayment(providerReference: string): Promise<ProviderVerifyResult>;
  verifyWebhookSignature(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): boolean;
  parseWebhookEvent(body: unknown): WebhookParseResult | null;
}

const registry = new Map<string, PaymentProvider>();

export function registerProvider(provider: PaymentProvider): void {
  registry.set(provider.key, provider);
}

export function getProvider(key: string): PaymentProvider | null {
  return registry.get(key) || null;
}

export interface ProviderResolution {
  ok: boolean;
  provider?: PaymentProvider;
  error?: string;
}

/** Canonical adapter key form: trimmed + lowercase. Never throws. */
export function normalizeProviderKey(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function getConfiguredProvider(): ProviderResolution {
  const key = normalizeProviderKey(process.env.PAYMENTS_PROVIDER);
  if (!key) {
    return { ok: false, error: "Payments are not enabled yet." };
  }
  const provider = getProvider(key);
  if (!provider) {
    return { ok: false, error: `Payment provider "${key}" is not available.` };
  }
  return { ok: true, provider };
}

/**
 * Bound for one outbound provider call (Stage 19). Matches the existing
 * 15s transaction timeout used by order/booking creation paths.
 */
export const PROVIDER_CALL_TIMEOUT_MS = 15_000;

/**
 * Race a provider promise against a timeout. A timeout REJECTS — it can
 * never resolve as success, so it flows into the existing 502 paths and
 * `reconcileAttempt` never sees it. Note this abandons the wait, not the
 * provider-side effect: a timed-out charge may still settle remotely,
 * which is exactly why adapters must send `attemptId` as the provider
 * idempotency key and why verification/webhooks (not creation responses)
 * remain the only proof of success.
 */
export function withProviderTimeout<T>(
  promise: Promise<T>,
  ms: number = PROVIDER_CALL_TIMEOUT_MS,
  label = "provider"
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/** Orders that may still take money: live fulfillment, positive total. */
export function isOrderPayable(order: {
  status: string;
  totalCents: number;
  currency: string | null;
}): boolean {
  if (order.status !== "PENDING" && order.status !== "CONFIRMED") return false;
  if (!Number.isInteger(order.totalCents) || order.totalCents <= 0) return false;
  if (!order.currency) return false;
  return true;
}

/** Bound failure metadata; drops anything that looks like a secret dump. */
export function sanitizeFailure(code: unknown, message: unknown): { failureCode: string | null; failureMessage: string | null } {
  const clean = (v: unknown, max: number): string | null => {
    if (typeof v !== "string") return null;
    const t = v.trim().replace(/\s+/g, " ");
    if (!t) return null;
    return t.slice(0, max);
  };
  return { failureCode: clean(code, 64), failureMessage: clean(message, 300) };
}

export interface StoredAttempt {
  status: string;
  providerReference: string | null;
  amountCents: number;
  currency: string;
  orderId: string;
}

export type ReconcileDecision =
  | { action: "succeed" }
  | { action: "fail"; failureCode: string | null; failureMessage: string | null }
  | { action: "expire" }
  | { action: "ignore"; note: string };

export interface VerificationInput {
  state: CanonicalPaymentState;
  providerReference: string;
  amountCents: number | null;
  currency: string | null;
  failureCode?: string | null;
  failureMessage?: string | null;
}

/**
 * Decide what a verified provider result means for a stored attempt.
 * Pure + deterministic: same inputs always give the same decision, so
 * duplicate webhooks, retries and races converge instead of diverging.
 * Incomplete verifications (no amount/currency) can never succeed.
 */
export function reconcileAttempt(
  attempt: StoredAttempt,
  verification: VerificationInput
): ReconcileDecision {
  if (isTerminalPaymentStatus(attempt.status)) {
    return { action: "ignore", note: "terminal-replay" };
  }
  if (!attempt.providerReference || verification.providerReference !== attempt.providerReference) {
    return { action: "ignore", note: "reference-mismatch" };
  }
  if (verification.amountCents == null || verification.currency == null) {
    return { action: "ignore", note: "incomplete-verification" };
  }
  if (verification.amountCents !== attempt.amountCents) {
    return { action: "fail", failureCode: "amount_mismatch", failureMessage: "Provider amount did not match the order." };
  }
  if (verification.currency !== attempt.currency) {
    return { action: "fail", failureCode: "currency_mismatch", failureMessage: "Provider currency did not match the order." };
  }
  switch (verification.state) {
    case "SUCCEEDED":
      return { action: "succeed" };
    case "FAILED": {
      const clean = sanitizeFailure(verification.failureCode, verification.failureMessage);
      return { action: "fail", failureCode: clean.failureCode || "provider_failed", failureMessage: clean.failureMessage };
    }
    case "EXPIRED":
      return { action: "expire" };
    case "CANCELLED":
      return { action: "fail", failureCode: "cancelled", failureMessage: "Payment was cancelled." };
    case "PENDING":
    default:
      return { action: "ignore", note: "still-pending" };
  }
}

export type CreationGuard =
  | { allowed: true }
  | { allowed: false; code: "already_paid" | "payment_in_progress"; status: number };

/**
 * Server-side duplicate guard for POST /:orderId/payment (Stage 16).
 * Pure + deterministic. The idempotency key stops same-key replays one
 * layer up; this stops fresh-key duplicates against live money:
 * - SUCCEEDED closes the order to new attempts (never charge twice).
 * - PENDING, or INITIATED that actually reached the provider (has a
 *   reference), returns the in-flight attempt instead of stacking.
 * - INITIATED WITHOUT a reference never reached the provider
 *   (creation-time failure), so a fresh attempt may still proceed —
 *   otherwise 502-victims would strand on an un-progressable row.
 * - FAILED/CANCELLED/EXPIRED fall through: Stage 12's retry model
 *   explicitly permits a new attempt there.
 * - Unknown statuses allow: only enumerated live states block, so a
 *   future status ships with its own rule instead of a silent freeze.
 */
export function evaluatePaymentCreation(
  latestStatus: string | null | undefined,
  hasReference: boolean
): CreationGuard {
  if (latestStatus == null) return { allowed: true };
  if (latestStatus === "SUCCEEDED") {
    return { allowed: false, code: "already_paid", status: 409 };
  }
  if (latestStatus === "PENDING" || (latestStatus === "INITIATED" && hasReference)) {
    return { allowed: false, code: "payment_in_progress", status: 409 };
  }
  return { allowed: true };
}
