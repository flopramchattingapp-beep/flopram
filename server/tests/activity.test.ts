import {
  ACTIVITY_LIMITS,
  activityCounts,
  mergeActivityFeed,
  nextBusinessStatuses,
} from "../src/lib/activity";

const order = (over: any = {}) => ({
  id: "o1",
  orderNumber: "FP-ABCDEFGH",
  status: "PENDING",
  currency: "USD",
  subtotalCents: 5000,
  totalCents: 5000,
  customerNote: null,
  createdAt: "2026-02-01T10:00:00.000Z",
  updatedAt: "2026-02-02T10:00:00.000Z",
  business: null,
  customer: null,
  items: [],
  itemCount: 0,
  payment: null,
  ...over,
});

const booking = (over: any = {}) => ({
  id: "b1",
  bookingNumber: "BK-ABCDEFGH",
  status: "REQUESTED",
  serviceName: "Fade",
  catalogItemId: "i1",
  startAt: "2026-03-01T10:00:00.000Z",
  endAt: "2026-03-01T11:00:00.000Z",
  timezone: "UTC",
  customerNote: null,
  businessNote: null,
  cancelReason: null,
  createdAt: "2026-02-01T00:00:00.000Z",
  updatedAt: "2026-02-01T00:00:00.000Z",
  business: null,
  customer: null,
  ...over,
});

describe("activity aggregation", () => {
  describe("mergeActivityFeed", () => {
    it("interleaves newest-first with kind discrimination", () => {
      const feed = mergeActivityFeed([order()], [booking()]);
      expect(feed).toHaveLength(2);
      // Booking startAt (Mar) sorts above order updatedAt (Feb).
      expect(feed[0].kind).toBe("booking");
      expect(feed[1].kind).toBe("order");
      expect(feed[0].item).toBeDefined();
      expect(feed[1].item).toBeDefined();
    });

    it("derives honest actions from the domain matrices", () => {
      const feed = mergeActivityFeed(
        [order(), order({ id: "o2", status: "COMPLETED" })],
        [booking(), booking({ id: "b2", status: "CANCELLED" })]
      );
      const pending = feed.find((f) => (f.item as any).id === "o1")!;
      expect(pending.cancelable).toBe(true);
      expect(pending.businessNext).toContain("CONFIRMED");
      const done = feed.find((f) => (f.item as any).id === "o2")!;
      expect(done.cancelable).toBe(false);
      expect(done.businessNext).toEqual([]);
      const requested = feed.find((f) => (f.item as any).id === "b1")!;
      expect(requested.cancelable).toBe(true);
      expect(requested.businessNext).toEqual(
        expect.arrayContaining(["CONFIRMED", "CANCELLED"])
      );
      const cancelled = feed.find((f) => (f.item as any).id === "b2")!;
      expect(cancelled.cancelable).toBe(false);
      expect(cancelled.businessNext).toEqual([]);
    });

    it("caps the feed and tolerates bad input", () => {
      const many = Array.from({ length: 60 }, (_, i) => order({ id: `o${i}` }));
      expect(mergeActivityFeed(many, [], 10)).toHaveLength(10);
      expect(mergeActivityFeed([], [])).toEqual([]);
      expect(mergeActivityFeed(null as any, undefined as any)).toEqual([]);
      expect(mergeActivityFeed([order()], [booking()]).length).toBeLessThanOrEqual(
        ACTIVITY_LIMITS.perTypeTake * 2
      );
    });

    it("passes domain DTOs through untouched (no re-projection)", () => {
      const o = order({ customerNote: "call me" });
      const feed = mergeActivityFeed([o], []);
      expect(feed[0].item).toBe(o);
    });
  });

  describe("nextBusinessStatuses", () => {
    it("follows the order lifecycle", () => {
      expect(nextBusinessStatuses("order", "PENDING")).toEqual(
        expect.arrayContaining(["CONFIRMED", "CANCELLED"])
      );
      expect(nextBusinessStatuses("order", "READY")).toEqual(
        expect.arrayContaining(["COMPLETED", "CANCELLED"])
      );
      expect(nextBusinessStatuses("order", "COMPLETED")).toEqual([]);
    });

    it("follows the booking lifecycle", () => {
      expect(nextBusinessStatuses("booking", "REQUESTED")).toEqual(
        expect.arrayContaining(["CONFIRMED", "CANCELLED"])
      );
      expect(nextBusinessStatuses("booking", "CONFIRMED")).toEqual(
        expect.arrayContaining(["IN_PROGRESS", "CANCELLED", "NO_SHOW"])
      );
      expect(nextBusinessStatuses("booking", "NO_SHOW")).toEqual([]);
    });

    it("rejects unknown states", () => {
      expect(nextBusinessStatuses("order", "PAID")).toEqual([]);
      expect(nextBusinessStatuses("booking", "")).toEqual([]);
    });
  });

  describe("activityCounts", () => {
    it("sums awaiting-business from real counts", () => {
      expect(
        activityCounts({ activeOrders: 3, upcomingBookings: 2, pendingOrders: 1, requestedBookings: 1 })
      ).toEqual({ activeOrders: 3, upcomingBookings: 2, awaitingBusiness: 2 });
      expect(
        activityCounts({ activeOrders: 0, upcomingBookings: 0, pendingOrders: 0, requestedBookings: 0 })
      ).toEqual({ activeOrders: 0, upcomingBookings: 0, awaitingBusiness: 0 });
    });

    it("sanitizes non-numeric input instead of leaking NaN", () => {
      expect(
        activityCounts({ activeOrders: NaN, upcomingBookings: -2, pendingOrders: "3", requestedBookings: null })
      ).toEqual({ activeOrders: 0, upcomingBookings: 0, awaitingBusiness: 0 });
    });
  });
});
