import { Router, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate, AuthRequest } from "../middleware/auth";
import {
  getConfiguredProvider,
  isOrderPayable,
  reconcileAttempt,
  evaluatePaymentCreation,
  withProviderTimeout,
  PROVIDER_CALL_TIMEOUT_MS,
} from "../lib/payments";
import {
  recordTransactionEvent,
  paymentSucceededCopy,
  paymentFailedCopy,
} from "../lib/transactionEvents";
import { cleanClientKey } from "../lib/order";

const router = Router();
const prisma: any = new PrismaClient();

// Customer-safe attempt shape. Never includes keys, secrets, raw
// provider payloads, or internal auth material.
const ATTEMPT_SAFE_SELECT = {
  id: true,
  orderId: true,
  amountCents: true,
  currency: true,
  status: true,
  provider: true,
  providerReference: true,
  failureCode: true,
  failureMessage: true,
  completedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

function safeAttempt(row: any) {
  if (!row) return null;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(ATTEMPT_SAFE_SELECT)) out[key] = row[key] ?? null;
  return out;
}

// Exported for contract tests (Stage 16): locks the allowlist so no
// secret, key, or internal field can ever reach the client DTO.
export { safeAttempt };

async function ownedOrder(orderId: string, customerId: string) {
  return prisma.order.findFirst({
    where: { id: orderId, customerId },
    select: {
      id: true,
      orderNumber: true,
      status: true,
      totalCents: true,
      currency: true,
      businessOwnerId: true,
    },
  });
}

// ─── Create (or replay) a payment attempt ───

router.post("/:orderId/payment", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const customerId = req.userId!;
    const headerKey = req.headers["x-idempotency-key"];
    const clientKey = cleanClientKey(typeof headerKey === "string" ? headerKey : null);
    if (!clientKey) {
      return res.status(400).json({ error: "A request key is required. Please try again." });
    }
    const order = await ownedOrder(req.params.orderId, customerId);
    if (!order) return res.status(404).json({ error: "Order not found" });
    if (!isOrderPayable(order)) {
      return res.status(400).json({ error: "This order can't be paid in its current state." });
    }

    // Same key → same attempt (double-tap / retry / resume safe).
    const prior = await prisma.paymentAttempt.findFirst({
      where: { orderId: order.id, idempotencyKey: clientKey },
      select: ATTEMPT_SAFE_SELECT,
    });
    if (prior) return res.json({ attempt: safeAttempt(prior), replayed: true });

    const configured = getConfiguredProvider();
    if (!configured.ok) {
      // Fail fast with NO row and NO lock: there is nothing to verify
      // against, so recording an attempt would only manufacture failure
      // history.
      return res.status(503).json({ error: configured.error, code: "provider_unconfigured" });
    }

    // Mint exactly one live attempt per order (Stage 20). The guard MUST
    // be re-checked inside the same locked transaction that creates the
    // row: without serialization, two simultaneous fresh-key requests
    // could both pass an unlocked check and mint duplicate live attempts
    // (duplicate provider charges). pg_advisory_xact_lock is per-order,
    // auto-released at commit/rollback, leaf-only (no nesting → no
    // deadlock), and needs no schema change. FAILED/CANCELLED/EXPIRED
    // still fall through to Stage 12's retry path below.
    let attempt;
    try {
      const minted: any = await prisma.$transaction(
        async (tx: any) => {
          await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${"payment:" + order.id}))`;
          const latestTx = await tx.paymentAttempt.findFirst({
            where: { orderId: order.id },
            orderBy: { createdAt: "desc" },
            select: ATTEMPT_SAFE_SELECT,
          });
          const inner = evaluatePaymentCreation(latestTx?.status ?? null, !!latestTx?.providerReference);
          // NOTE: explicit `=== false` (not `!inner.allowed`): this
          // project compiles without strictNullChecks, where
          // falsy-narrowing does not discriminate the union.
          if (inner.allowed === false) {
            return { blocked: inner, latest: latestTx };
          }
          const row = await tx.paymentAttempt.create({
            data: {
              orderId: order.id,
              customerId,
              businessOwnerId: order.businessOwnerId,
              amountCents: order.totalCents,
              currency: order.currency,
              status: "INITIATED",
              provider: configured.provider.key,
              idempotencyKey: clientKey,
            },
            select: ATTEMPT_SAFE_SELECT,
          });
          return { blocked: null, latest: row };
        },
        { timeout: 15000 }
      );
      if (minted.blocked) {
        const g = minted.blocked;
        if (g.code === "already_paid") {
          return res.status(g.status).json({
            error: "This order is already paid.",
            code: g.code,
            attempt: safeAttempt(minted.latest),
          });
        }
        return res.json({ attempt: safeAttempt(minted.latest), inProgress: true });
      }
      attempt = minted.latest;
    } catch (e: any) {
      if (e?.code === "P2002") {
        // Concurrent same-key winner already created it — return theirs.
        const winner = await prisma.paymentAttempt.findFirst({
          where: { orderId: order.id, idempotencyKey: clientKey },
          select: ATTEMPT_SAFE_SELECT,
        });
        if (winner) return res.json({ attempt: safeAttempt(winner), replayed: true });
      }
      throw e;
    }

    // Hand the server-derived amount to the provider. Any provider-side
    // failure leaves the attempt INITIATED (never sent) so the same key
    // retries cleanly; only verified results move it. The call is bounded
    // so a hung provider cannot hold the request (or the customer) forever;
    // a timeout rejects into the 502 path below, never into success.
    try {
      const created = await withProviderTimeout(
        configured.provider.createPayment({
          attemptId: attempt.id,
          orderNumber: order.orderNumber,
          amountCents: order.totalCents,
          currency: order.currency,
        }),
        PROVIDER_CALL_TIMEOUT_MS,
        "createPayment"
      );
      attempt = await prisma.paymentAttempt.update({
        where: { id: attempt.id },
        data: { status: "PENDING", providerReference: created.providerReference },
        select: ATTEMPT_SAFE_SELECT,
      });
      return res.status(201).json({ attempt: safeAttempt(attempt), nextAction: created.nextAction || { type: "none" } });
    } catch (e: any) {
      console.error("Payment provider create failed:", {
        attemptId: attempt.id,
        orderId: order.id,
        provider: configured.provider.key,
        message: e?.message || "unknown",
      });
      return res.status(502).json({
        error: "Payment provider unavailable. Try again.",
        code: "provider_unavailable",
        attempt: safeAttempt(attempt),
      });
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Read latest attempt state (owner only) ───

router.get("/:orderId/payment", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const order = await ownedOrder(req.params.orderId, req.userId!);
    if (!order) return res.status(404).json({ error: "Order not found" });
    const attempt = await prisma.paymentAttempt.findFirst({
      where: { orderId: order.id },
      orderBy: { createdAt: "desc" },
      select: ATTEMPT_SAFE_SELECT,
    });
    return res.json({ attempt: safeAttempt(attempt), payable: isOrderPayable(order) });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Manual server-side verification (owner only) ───

router.post("/:orderId/payment/:attemptId/verify", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const order = await ownedOrder(req.params.orderId, req.userId!);
    if (!order) return res.status(404).json({ error: "Order not found" });
    const attempt = await prisma.paymentAttempt.findFirst({
      where: { id: req.params.attemptId, orderId: order.id },
    });
    if (!attempt) return res.status(404).json({ error: "Payment not found" });
    if (!attempt.providerReference) {
      return res.status(400).json({ error: "Nothing to verify yet." });
    }
    const configured = getConfiguredProvider();
    if (!configured.ok) {
      return res.status(503).json({ error: configured.error, code: "provider_unconfigured" });
    }
    let verification;
    try {
      verification = await withProviderTimeout(
        configured.provider.verifyPayment(attempt.providerReference),
        PROVIDER_CALL_TIMEOUT_MS,
        "verifyPayment"
      );
    } catch (e: any) {
      console.error("Payment verification failed:", {
        attemptId: attempt.id,
        orderId: order.id,
        provider: configured.provider.key,
        message: e?.message || "unknown",
      });
      return res.status(502).json({ error: "Could not verify with the provider. Try again." });
    }
    const decision = reconcileAttempt(
      {
        status: attempt.status,
        providerReference: attempt.providerReference,
        amountCents: attempt.amountCents,
        currency: attempt.currency,
        orderId: attempt.orderId,
      },
      verification
    );
    if (decision.action === "ignore") {
      return res.json({ attempt: safeAttempt(attempt), note: decision.note });
    }
    const data: any =
      decision.action === "succeed"
        ? { status: "SUCCEEDED", completedAt: new Date() }
        : decision.action === "expire"
          ? { status: "EXPIRED" }
          : { status: "FAILED", failureCode: decision.failureCode, failureMessage: decision.failureMessage };
    const updated = await prisma.paymentAttempt.update({
      where: { id: attempt.id },
      data,
      select: ATTEMPT_SAFE_SELECT,
    });
    // Stage 18: payment outcome events for the customer, post-commit only
    // and only when the transition actually applied (ignore → no event).
    // Only persisted SUCCEEDED/FAILED outcomes ever produce events.
    if (decision.action === "succeed" || decision.action === "fail") {
      try {
        const forNumber = await prisma.order.findUnique({
          where: { id: attempt.orderId },
          select: { orderNumber: true },
        });
        const outcome = decision.action === "succeed" ? "succeeded" : "failed";
        const copy =
          outcome === "succeeded"
            ? paymentSucceededCopy({
                amountCents: attempt.amountCents,
                currency: attempt.currency,
                orderNumber: forNumber?.orderNumber ?? null,
                failureMessage: null,
              })
            : paymentFailedCopy({
                amountCents: attempt.amountCents,
                currency: attempt.currency,
                orderNumber: forNumber?.orderNumber ?? null,
                failureMessage:
                  decision.action === "fail" ? (decision.failureMessage ?? null) : null,
              });
        await recordTransactionEvent(
          prisma,
          {
            kind: outcome === "succeeded" ? "PAYMENT_SUCCEEDED" : "PAYMENT_FAILED",
            entityType: "order",
            entityId: attempt.orderId,
            dedupId: attempt.id,
            recipientId: attempt.customerId,
            ...copy,
          },
          { outcome }
        );
      } catch (e: any) {
        console.error("tx event failed:", { kind: "PAYMENT", attemptId: attempt.id });
      }
    }
    return res.json({ attempt: safeAttempt(updated) });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
