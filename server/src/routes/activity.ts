import { Router, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate, AuthRequest } from "../middleware/auth";
import { toPublicOrder } from "../lib/order";
import { toPublicBooking } from "../lib/booking";
import { ACTIVITY_LIMITS, activityCounts, mergeActivityFeed } from "../lib/activity";
import { ORDER_LIST_SELECT } from "./order";
import { BOOKING_LIST_SELECT } from "./bookings";

const router = Router();
const prisma: any = new PrismaClient();

const ORDER_TERMINAL = ["COMPLETED", "CANCELLED"] as const;

/**
 * Operations hub reads (Stage 14). Strictly read-only projections over
 * the existing Order/Booking domains: same ownership scoping, same
 * allowlisted DTOs, same bounded takes as the domain list endpoints.
 * Counts come from COUNT queries (never the bounded window). No new
 * domain, no mutations, no status logic here.
 */

router.get("/", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const customerId = req.userId!;
    const now = new Date();
    const [orderRows, bookingRows, activeOrders, upcomingBookings, pendingOrders, requestedBookings] =
      await Promise.all([
        prisma.order.findMany({
          where: { customerId },
          select: ORDER_LIST_SELECT,
          orderBy: { updatedAt: "desc" },
          take: ACTIVITY_LIMITS.perTypeTake,
        }),
        prisma.booking.findMany({
          where: { customerId },
          select: BOOKING_LIST_SELECT,
          orderBy: { startAt: "desc" },
          take: ACTIVITY_LIMITS.perTypeTake,
        }),
        prisma.order.count({
          where: { customerId, status: { notIn: [...ORDER_TERMINAL] } },
        }),
        prisma.booking.count({
          where: { customerId, status: { not: "CANCELLED" }, startAt: { gte: now } },
        }),
        prisma.order.count({ where: { customerId, status: "PENDING" } }),
        prisma.booking.count({ where: { customerId, status: "REQUESTED" } }),
      ]);
    const orders = orderRows.map(toPublicOrder);
    const bookings = bookingRows.map(toPublicBooking);
    return res.json({
      counts: activityCounts({ activeOrders, upcomingBookings, pendingOrders, requestedBookings }),
      feed: mergeActivityFeed(orders, bookings),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.get("/business", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const businessOwnerId = req.userId!;
    const now = new Date();
    const [orderRows, bookingRows, activeOrders, upcomingBookings, pendingOrders, requestedBookings] =
      await Promise.all([
        prisma.order.findMany({
          where: { businessOwnerId },
          select: ORDER_LIST_SELECT,
          orderBy: { createdAt: "desc" },
          take: ACTIVITY_LIMITS.perTypeTake,
        }),
        prisma.booking.findMany({
          where: { businessOwnerId },
          select: BOOKING_LIST_SELECT,
          orderBy: { startAt: "asc" },
          take: ACTIVITY_LIMITS.perTypeTake,
        }),
        prisma.order.count({
          where: { businessOwnerId, status: { notIn: [...ORDER_TERMINAL] } },
        }),
        prisma.booking.count({
          where: { businessOwnerId, status: { not: "CANCELLED" }, startAt: { gte: now } },
        }),
        prisma.order.count({ where: { businessOwnerId, status: "PENDING" } }),
        prisma.booking.count({ where: { businessOwnerId, status: "REQUESTED" } }),
      ]);
    const orders = orderRows.map(toPublicOrder);
    const bookings = bookingRows.map(toPublicBooking);
    return res.json({
      counts: activityCounts({ activeOrders, upcomingBookings, pendingOrders, requestedBookings }),
      feed: mergeActivityFeed(orders, bookings),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
