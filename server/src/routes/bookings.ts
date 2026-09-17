import { Router, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate, AuthRequest } from "../middleware/auth";
import {
  BOOKING_LIMITS,
  BOOKING_BLOCKING_STATUSES,
  canTransitionBooking,
  generateBookingNumber,
  parseBookingInstant,
  validateBookingWindow,
  windowWithinHours,
  computeDaySlots,
  cleanBookingNote,
  validateWeekHoursInput,
  resolveBusinessTimezone,
  zonedTimeToUtc,
  zonedWallTime,
  toPublicBooking,
} from "../lib/booking";
import { cleanClientKey } from "../lib/order";
import {
  recordTransactionEvent,
  bookingCreatedCopy,
  bookingStatusCopy,
} from "../lib/transactionEvents";

const router = Router();
const prisma: any = new PrismaClient();

// Bounded shapes. Customer rows never include emails/phones; business
// rows never include tokens. Times always serialize as UTC ISO strings
// via toPublicBooking; `timezone` tells the client how to display them.
const BOOKING_READ_SELECT = {
  id: true,
  bookingNumber: true,
  status: true,
  serviceName: true,
  catalogItemId: true,
  startAt: true,
  endAt: true,
  timezone: true,
  customerNote: true,
  businessNote: true,
  cancelReason: true,
  createdAt: true,
  updatedAt: true,
  customer: { select: { id: true, username: true, avatar: true } },
  businessOwner: {
    select: {
      id: true,
      username: true,
      avatar: true,
      isVerified: true,
      businessProfile: { select: { businessName: true } },
    },
  },
} as const;

const BOOKING_LIST_SELECT = {
  id: true,
  bookingNumber: true,
  status: true,
  serviceName: true,
  catalogItemId: true,
  startAt: true,
  endAt: true,
  timezone: true,
  createdAt: true,
  updatedAt: true,
  customer: { select: { id: true, username: true, avatar: true } },
  businessOwner: {
    select: {
      id: true,
      username: true,
      avatar: true,
      isVerified: true,
      businessProfile: { select: { businessName: true } },
    },
  },
} as const;

// Exported for the read-only activity feed (Stage 14): same bounded,
// allowlisted shape, no second source of truth for "what a list row is".
export { BOOKING_LIST_SELECT };

const SERVICE_SELECT = {
  id: true,
  kind: true,
  name: true,
  description: true,
  durationMinutes: true,
  isPublished: true,
  ownerId: true,
} as const;

function isUniqueConflict(err: any): boolean {
  return !!err && (err.code === "P2002" || String(err.message || "").includes("Unique constraint"));
}

/** Blocking (slot-holding) bookings of one business overlapping a range. */
async function overlappingBookings(db: any, businessOwnerId: string, startAt: Date, endAt: Date) {
  return db.booking.findMany({
    where: {
      businessOwnerId,
      status: { in: [...BOOKING_BLOCKING_STATUSES] },
      startAt: { lt: endAt },
      endAt: { gt: startAt },
    },
    select: { id: true, startAt: true, endAt: true, status: true },
  });
}

// ─── Business reads/writes FIRST so "business" never matches :id ───

router.get("/business/bookings", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await prisma.booking.findMany({
      where: { businessOwnerId: req.userId! },
      select: BOOKING_LIST_SELECT,
      orderBy: { startAt: "asc" },
      take: BOOKING_LIMITS.listTake,
    });
    return res.json(rows.map(toPublicBooking));
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.get("/business/bookings/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const row = await prisma.booking.findFirst({
      where: { id: req.params.id, businessOwnerId: req.userId! },
      select: BOOKING_READ_SELECT,
    });
    if (!row) return res.status(404).json({ error: "Booking not found" });
    return res.json(toPublicBooking(row));
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.patch("/business/bookings/:id/status", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const next =
      typeof (req.body as any)?.status === "string"
        ? (req.body as any).status.trim().toUpperCase()
        : "";
    const note = cleanBookingNote((req.body as any)?.businessNote);
    const row = await prisma.booking.findFirst({
      where: { id: req.params.id, businessOwnerId: req.userId! },
      select: { id: true, status: true },
    });
    if (!row) return res.status(404).json({ error: "Booking not found" });
    if (!canTransitionBooking(row.status, next, "business")) {
      return res
        .status(400)
        .json({ error: `Cannot move this booking from ${row.status} to ${next || "that state"}` });
    }
    const data: Record<string, unknown> = { status: next };
    if (note !== null) data.businessNote = note;
    if (next === "CANCELLED") {
      const reason = cleanBookingNote((req.body as any)?.cancelReason, BOOKING_LIMITS.cancelReasonMax);
      if (reason !== null) data.cancelReason = reason;
    }
    const updated = await prisma.booking.update({
      where: { id: req.params.id },
      data,
      select: BOOKING_READ_SELECT,
    });
    const dto: any = toPublicBooking(updated);
    // Stage 18: best-effort customer event, post-commit only.
    try {
      await recordTransactionEvent(
        prisma,
        {
          kind: "BOOKING_STATUS_CHANGED",
          entityType: "booking",
          entityId: dto.id,
          recipientId: dto.customer?.id,
          ...bookingStatusCopy({
            bookingNumber: dto.bookingNumber,
            status: next,
            serviceName: dto.serviceName,
            startAt: dto.startAt,
            timezone: dto.timezone,
            businessName: dto.business?.businessName ?? null,
            customerName: null,
          }),
        },
        { toStatus: next }
      );
    } catch (e: any) {
      console.error("tx event failed:", { kind: "BOOKING_STATUS_CHANGED", bookingId: dto.id });
    }
    return res.json(dto);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Business hours (owner-managed, full-week replace) ───

router.get("/business/hours", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await prisma.businessHours.findMany({
      where: { ownerId: req.userId! },
      orderBy: { dayOfWeek: "asc" },
    });
    return res.json(rows);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.put("/business/hours", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = validateWeekHoursInput(req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    await prisma.$transaction(async (tx: any) => {
      await tx.businessHours.deleteMany({ where: { ownerId: req.userId! } });
      await tx.businessHours.createMany({
        data: parsed.value!.map((h) => ({ ownerId: req.userId!, ...h })),
      });
    });
    const rows = await prisma.businessHours.findMany({
      where: { ownerId: req.userId! },
      orderBy: { dayOfWeek: "asc" },
    });
    return res.json(rows);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Customer reads ───

router.get("/", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await prisma.booking.findMany({
      where: { customerId: req.userId! },
      select: BOOKING_LIST_SELECT,
      orderBy: { startAt: "desc" },
      take: BOOKING_LIMITS.listTake,
    });
    return res.json(rows.map(toPublicBooking));
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.get("/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const row = await prisma.booking.findFirst({
      where: { id: req.params.id, customerId: req.userId! },
      select: BOOKING_READ_SELECT,
    });
    if (!row) return res.status(404).json({ error: "Booking not found" });
    return res.json(toPublicBooking(row));
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post("/:id/cancel", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const row = await prisma.booking.findFirst({
      where: { id: req.params.id, customerId: req.userId! },
      select: { id: true, status: true },
    });
    if (!row) return res.status(404).json({ error: "Booking not found" });
    if (!canTransitionBooking(row.status, "CANCELLED", "customer")) {
      return res.status(400).json({ error: "This booking can no longer be cancelled" });
    }
    const reason = cleanBookingNote((req.body as any)?.reason, BOOKING_LIMITS.cancelReasonMax);
    const updated = await prisma.booking.update({
      where: { id: req.params.id },
      data: { status: "CANCELLED", cancelReason: reason },
      select: BOOKING_READ_SELECT,
    });
    const cancelled: any = toPublicBooking(updated);
    // Stage 18: the business must see the customer's cancellation.
    try {
      await recordTransactionEvent(
        prisma,
        {
          kind: "BOOKING_STATUS_CHANGED",
          entityType: "booking",
          entityId: cancelled.id,
          recipientId: cancelled.business?.userId,
          ...bookingStatusCopy({
            bookingNumber: cancelled.bookingNumber,
            status: "CANCELLED",
            serviceName: cancelled.serviceName,
            startAt: cancelled.startAt,
            timezone: cancelled.timezone,
            businessName: null,
            customerName: cancelled.customer?.username ?? null,
          }),
        },
        { toStatus: "CANCELLED" }
      );
    } catch (e: any) {
      console.error("tx event failed:", { kind: "BOOKING_STATUS_CHANGED", bookingId: cancelled.id });
    }
    return res.json(cancelled);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Server-derived availability (authoritative; client never decides) ───

router.get("/availability", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const businessId = typeof req.query.businessId === "string" ? req.query.businessId : "";
    const catalogItemId = typeof req.query.catalogItemId === "string" ? req.query.catalogItemId : "";
    const date = typeof req.query.date === "string" ? req.query.date : "";
    if (!businessId || !catalogItemId || !date) {
      return res.status(400).json({ error: "businessId, catalogItemId and date are required" });
    }
    const service = await prisma.catalogItem.findFirst({
      where: { id: catalogItemId, ownerId: businessId },
      select: SERVICE_SELECT,
    });
    if (
      !service ||
      service.kind !== "SERVICE" ||
      !service.isPublished ||
      typeof service.durationMinutes !== "number"
    ) {
      return res.status(404).json({ error: "Service not available for booking" });
    }
    const profile = await prisma.businessProfile.findUnique({
      where: { userId: businessId },
      select: { timezone: true },
    });
    if (!profile) return res.status(404).json({ error: "Business not found" });
    const zone = resolveBusinessTimezone(profile.timezone);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
    if (!m) return res.status(400).json({ error: "Date must be YYYY-MM-DD" });
    const dayStart = zonedTimeToUtc(Number(m[1]), Number(m[2]), Number(m[3]), 0, 0, zone);
    if (!dayStart) return res.status(400).json({ error: "Invalid date" });
    // Prefetch window covers the whole business-local day on any
    // calendar (including 23/25-hour DST days); computeDaySlots below
    // applies the precise per-slot checks.
    const dayEnd = new Date(dayStart.getTime() + 26 * 60 * 60 * 1000);
    // Weekday in the BUSINESS zone (00:00 wall of the requested date).
    const wall = zonedWallTime(dayStart, zone);
    const hoursRow = wall
      ? await prisma.businessHours.findFirst({
          where: { ownerId: businessId, dayOfWeek: wall.dayOfWeek },
        })
      : null;
    if (!hoursRow) {
      return res.json({
        date,
        timezone: zone,
        durationMinutes: service.durationMinutes,
        open: null as null,
        slots: [],
      });
    }
    const existing = await prisma.booking.findMany({
      where: {
        businessOwnerId: businessId,
        status: { in: [...BOOKING_BLOCKING_STATUSES] },
        startAt: { lt: dayEnd },
        endAt: { gt: dayStart },
      },
      select: { startAt: true, endAt: true, status: true },
    });
    const slots = computeDaySlots({
      date: date.trim(),
      timeZone: zone,
      durationMinutes: service.durationMinutes,
      hours: {
        dayOfWeek: hoursRow.dayOfWeek,
        openMinutes: hoursRow.openMinutes,
        closeMinutes: hoursRow.closeMinutes,
        isClosed: hoursRow.isClosed,
      },
      existing,
    });
    return res.json({
      date,
      timezone: zone,
      durationMinutes: service.durationMinutes,
      open: hoursRow.isClosed
        ? null
        : { openMinutes: hoursRow.openMinutes, closeMinutes: hoursRow.closeMinutes },
      slots,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Booking creation: everything authoritative is server-derived ───

router.post("/", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const customerId = req.userId!;
    const catalogItemId =
      typeof (req.body as any)?.catalogItemId === "string"
        ? (req.body as any).catalogItemId.trim()
        : "";
    const note = cleanBookingNote((req.body as any)?.note);
    const headerKey = req.headers["x-idempotency-key"];
    const clientKey = cleanClientKey(typeof headerKey === "string" ? headerKey : null);
    if (!catalogItemId) {
      return res.status(400).json({ error: "Choose a service to book." });
    }
    const startAt = parseBookingInstant((req.body as any)?.startAt);
    if (!startAt) {
      return res.status(400).json({ error: "Pick a valid date and time." });
    }

    const service = await prisma.catalogItem.findFirst({
      where: { id: catalogItemId },
      select: SERVICE_SELECT,
    });
    if (
      !service ||
      service.kind !== "SERVICE" ||
      !service.isPublished ||
      typeof service.durationMinutes !== "number"
    ) {
      return res.status(400).json({ error: "This service cannot be booked right now." });
    }
    const profile = await prisma.businessProfile.findUnique({
      where: { userId: service.ownerId },
      select: { timezone: true },
    });
    if (!profile) {
      return res.status(400).json({ error: "This service cannot be booked right now." });
    }
    const zone = resolveBusinessTimezone(profile.timezone);
    const window = validateBookingWindow(startAt, service.durationMinutes);
    if (!window.ok) {
      return res.status(400).json({ error: window.error });
    }
    const startWall = zonedWallTime(window.startAt!, zone);
    if (!startWall) {
      return res.status(400).json({ error: "Pick a valid date and time." });
    }
    const hoursRow = await prisma.businessHours.findFirst({
      where: { ownerId: service.ownerId, dayOfWeek: startWall.dayOfWeek },
    });
    const fit = windowWithinHours(window.startAt!, window.endAt!, zone, hoursRow);
    if (!fit.ok) {
      return res.status(400).json({ error: fit.error });
    }

    const finishExisting = async () => {
      const rows = await prisma.booking.findMany({
        where: { customerId, clientKey: clientKey! },
        select: BOOKING_READ_SELECT,
        orderBy: { createdAt: "asc" },
      });
      return res.json({ booking: rows[0] ? toPublicBooking(rows[0]) : null, replayed: true });
    };

    if (clientKey) {
      const prior = await prisma.booking.findMany({
        where: { customerId, clientKey },
        select: { id: true },
      });
      if (prior.length > 0) return finishExisting();
    }

    // Concurrency: serialize creation per business behind a row lock on
    // the owner's User row, then re-check overlap inside the same
    // transaction. "Check then insert" WITHOUT the lock would admit
    // double bookings under concurrent requests; the lock closes that
    // race for every writer that takes it (all creation goes through
    // this route). Limitation: writers that bypass this route, or a
    // hours-schedule change racing creation, are not covered — both are
    // outside the application's write paths by construction.
    let createdId: string | null = null;
    let replayed = false;
    for (let attempt = 0; attempt < 4 && !createdId && !replayed; attempt++) {
      try {
        const out: { replay: boolean; id: string | null } = await prisma.$transaction(
          async (tx: any) => {
            await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${service.ownerId} FOR UPDATE`;
            if (clientKey) {
              const mine = await tx.booking.findMany({
                where: { customerId, clientKey },
                select: { id: true },
              });
              if (mine.length > 0) return { replay: true, id: null };
            }
            const clashes = await overlappingBookings(tx, service.ownerId, window.startAt!, window.endAt!);
            if (clashes.length > 0) {
              throw { status: 409, body: { error: "That time was just taken. Pick another slot." } };
            }
            const created = await tx.booking.create({
              data: {
                bookingNumber: generateBookingNumber(),
                customerId,
                businessOwnerId: service.ownerId,
                catalogItemId: service.id,
                serviceName: service.name,
                status: "REQUESTED",
                startAt: window.startAt!,
                endAt: window.endAt!,
                timezone: zone,
                customerNote: note,
                clientKey,
              },
              select: { id: true },
            });
            return { replay: false, id: created.id as string };
          },
          { timeout: 15000 }
        );
        if (out.replay) {
          replayed = true;
        } else {
          createdId = out.id;
        }
      } catch (e: any) {
        if (e && typeof e.status === "number") {
          return res.status(e.status).json(e.body);
        }
        if (isUniqueConflict(e)) {
          const targets: string[] = Array.isArray(e?.meta?.target)
            ? e.meta.target.map(String)
            : [];
          if (clientKey && targets.includes("clientKey")) return finishExisting();
          continue; // bookingNumber collision: regenerate and retry
        }
        throw e;
      }
    }

    if (replayed) return finishExisting();
    if (!createdId) {
      return res.status(500).json({ error: "Could not create your booking. Try again." });
    }
    const row = await prisma.booking.findUnique({
      where: { id: createdId },
      select: BOOKING_READ_SELECT,
    });
    const dto: any = toPublicBooking(row);
    // Stage 18: best-effort business event, post-commit only. Replays
    // return earlier and never reach here.
    try {
      await recordTransactionEvent(prisma, {
        kind: "BOOKING_CREATED",
        entityType: "booking",
        entityId: dto.id,
        recipientId: dto.business?.userId,
        ...bookingCreatedCopy({
          bookingNumber: dto.bookingNumber,
          status: dto.status,
          serviceName: dto.serviceName,
          startAt: dto.startAt,
          timezone: dto.timezone,
          businessName: null,
          customerName: dto.customer?.username ?? null,
        }),
      });
    } catch (e: any) {
      console.error("tx event failed:", { kind: "BOOKING_CREATED", bookingId: dto?.id });
    }
    return res.status(201).json({ booking: dto });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
