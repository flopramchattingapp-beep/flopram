import { Router, Response } from "express";
import express from "express";
import { PrismaClient } from "@prisma/client";
import { getProvider, normalizeProviderKey, getConfiguredProvider } from "../lib/payments";
import { reconcileAttempt } from "../lib/payments";
import {
  recordTransactionEvent,
  paymentSucceededCopy,
  paymentFailedCopy,
} from "../lib/transactionEvents";

const router = Router();
const prisma: any = new PrismaClient();

/**
 * Provider webhook endpoint (Stage 12).
 *
 * Mounted BEFORE the global JSON parser with a raw-body parser so HMAC
 * signatures (when a provider is onboarded) verify against exact bytes.
 * Every step is defensive: unknown provider → 404, bad signature → 401,
 * unparseable → 400, duplicate delivery → 200 no-op, unknown reference
 * → 200 acknowledged-ignored. Only a fully verified match moves money
 * state, inside one transaction with the event row.
 */
router.post(
  "/webhooks/:provider",
  express.raw({ type: "application/json", limit: "100kb" }),
  async (req: any, res: Response) => {
    try {
      const provider = getProvider(normalizeProviderKey(req.params.provider));
      if (!provider) return res.status(404).json({ error: "Unknown provider" });
      // Only the configured provider's callbacks are honored (Stage 19):
      // with no provider configured nothing can legitimately call back,
      // and after a provider switch the old adapter's late callbacks must
      // not move money. Same 404 either way — no configuration oracle.
      // (Mirrors the verify route, which already requires configuration.)
      const configured = getConfiguredProvider();
      if (!configured.ok || !configured.provider || configured.provider.key !== provider.key) {
        return res.status(404).json({ error: "Unknown provider" });
      }

      const raw: Buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body || {}));
      let authed = false;
      try {
        authed = provider.verifyWebhookSignature(raw, req.headers as any);
      } catch {
        authed = false;
      }
      if (!authed) return res.status(401).json({ error: "Invalid webhook signature" });

      let body: unknown;
      try {
        body = JSON.parse(raw.toString("utf8"));
      } catch {
        return res.status(400).json({ error: "Invalid webhook payload" });
      }
      const parsed = provider.parseWebhookEvent(body);
      if (!parsed) return res.status(400).json({ error: "Unrecognized webhook event" });

      const attempt = await prisma.paymentAttempt.findFirst({
        where: { providerReference: parsed.providerReference, provider: provider.key },
      });
      if (!attempt) {
        console.log("Payment webhook for unknown reference:", {
          provider: provider.key,
          eventId: parsed.eventId,
        });
        return res.json({ ok: true, ignored: "unknown_reference" });
      }

      try {
        const out = await prisma.$transaction(async (tx: any) => {
          // Event row first: a redelivered callback conflicts here and
          // short-circuits before any state can move twice.
          await tx.paymentEvent.create({
            data: { provider: provider.key, eventId: parsed.eventId, attemptId: attempt.id },
          });
          const fresh = await tx.paymentAttempt.findUnique({ where: { id: attempt.id } });
          const decision = reconcileAttempt(
            {
              status: fresh.status,
              providerReference: fresh.providerReference,
              amountCents: fresh.amountCents,
              currency: fresh.currency,
              orderId: fresh.orderId,
            },
            {
              state: parsed.state,
              providerReference: parsed.providerReference,
              amountCents: parsed.amountCents ?? null,
              currency: parsed.currency ?? null,
              failureCode: parsed.failureCode,
              failureMessage: parsed.failureMessage,
            }
          );
          if (decision.action === "ignore") return { changed: false, note: decision.note };
          const data: any =
            decision.action === "succeed"
              ? { status: "SUCCEEDED", completedAt: new Date() }
              : decision.action === "expire"
                ? { status: "EXPIRED" }
                : { status: "FAILED", failureCode: decision.failureCode, failureMessage: decision.failureMessage };
          await tx.paymentAttempt.update({ where: { id: attempt.id }, data });
          return { changed: true, action: decision.action };
        });
        // Stage 18: outcome events post-commit only, and only when the
        // transition actually applied (redeliveries converge on "ignore"
        // inside the transaction and emit nothing here).
        if (out && out.changed && (out.action === "succeed" || out.action === "fail")) {
          try {
            const done = await prisma.paymentAttempt.findUnique({ where: { id: attempt.id } });
            const forNumber = done
              ? await prisma.order.findUnique({ where: { id: done.orderId }, select: { orderNumber: true } })
              : null;
            if (done) {
              const outcome = out.action === "succeed" ? "succeeded" : "failed";
              const copy =
                outcome === "succeeded"
                  ? paymentSucceededCopy({
                      amountCents: done.amountCents,
                      currency: done.currency,
                      orderNumber: forNumber?.orderNumber ?? null,
                      failureMessage: null,
                    })
                  : paymentFailedCopy({
                      amountCents: done.amountCents,
                      currency: done.currency,
                      orderNumber: forNumber?.orderNumber ?? null,
                      failureMessage: done.failureMessage ?? null,
                    });
              await recordTransactionEvent(
                prisma,
                {
                  kind: outcome === "succeeded" ? "PAYMENT_SUCCEEDED" : "PAYMENT_FAILED",
                  entityType: "order",
                  entityId: done.orderId,
                  dedupId: done.id,
                  recipientId: done.customerId,
                  ...copy,
                },
                { outcome }
              );
            }
          } catch (e: any) {
            console.error("tx event failed:", { kind: "PAYMENT", attemptId: attempt.id });
          }
        }
        return res.json({ ok: true, ...out });
      } catch (e: any) {
        if (e?.code === "P2002") {
          return res.json({ ok: true, duplicate: true });
        }
        throw e;
      }
    } catch (err: any) {
      console.error("Payment webhook failed:", {
        provider: req.params?.provider,
        message: err?.message || "unknown",
      });
      return res.status(500).json({ error: "Webhook processing failed" });
    }
  }
);

export default router;
