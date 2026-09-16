import {
  BOOKING_STATUSES,
  BOOKING_LIMITS,
  canTransitionBooking,
  generateBookingNumber,
  normalizeTimezone,
  resolveBusinessTimezone,
  zonedWallTime,
  zonedTimeToUtc,
  parseBookingInstant,
  validateBookingWindow,
  rangesOverlap,
  windowWithinHours,
  hasConflict,
  computeDaySlots,
  cleanBookingNote,
  validateWeekHoursInput,
  parseDurationMinutes,
  isTerminalBookingStatus,
  isBlockingBookingStatus,
  toPublicBooking,
} from "../src/lib/booking";

describe("booking foundation", () => {
  describe("canTransitionBooking", () => {
    it("walks the business lifecycle forward", () => {
      const flow: [string, string][] = [
        ["REQUESTED", "CONFIRMED"],
        ["CONFIRMED", "IN_PROGRESS"],
        ["IN_PROGRESS", "COMPLETED"],
      ];
      for (const [from, to] of flow) {
        expect(canTransitionBooking(from, to, "business")).toBe(true);
      }
    });

    it("lets the business cancel live bookings and mark no-shows", () => {
      expect(canTransitionBooking("REQUESTED", "CANCELLED", "business")).toBe(true);
      expect(canTransitionBooking("CONFIRMED", "CANCELLED", "business")).toBe(true);
      expect(canTransitionBooking("CONFIRMED", "NO_SHOW", "business")).toBe(true);
      expect(canTransitionBooking("IN_PROGRESS", "CANCELLED", "business")).toBe(false);
      expect(canTransitionBooking("REQUESTED", "NO_SHOW", "business")).toBe(false);
    });

    it("never leaves terminal states", () => {
      for (const from of ["COMPLETED", "CANCELLED", "NO_SHOW"]) {
        for (const to of ["REQUESTED", "CONFIRMED", "IN_PROGRESS"]) {
          expect(canTransitionBooking(from, to, "business")).toBe(false);
        }
      }
    });

    it("lets customers cancel REQUESTED only", () => {
      expect(canTransitionBooking("REQUESTED", "CANCELLED", "customer")).toBe(true);
      expect(canTransitionBooking("CONFIRMED", "CANCELLED", "customer")).toBe(false);
      expect(canTransitionBooking("REQUESTED", "CONFIRMED", "customer")).toBe(false);
    });

    it("rejects unknown states and payment-like states", () => {
      expect(canTransitionBooking("REQUESTED", "PAID", "business")).toBe(false);
      expect(canTransitionBooking("PAID", "COMPLETED", "business")).toBe(false);
      expect(canTransitionBooking("", "REQUESTED", "business")).toBe(false);
    });

    it("covers the documented lifecycle", () => {
      expect(BOOKING_STATUSES).toEqual(
        expect.arrayContaining(["REQUESTED", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED", "NO_SHOW"])
      );
      expect(BOOKING_STATUSES).not.toContain("PAID");
    });
  });

  describe("generateBookingNumber", () => {
    it("is readable, prefixed and non-sequential", () => {
      const a = generateBookingNumber();
      const b = generateBookingNumber();
      expect(a).toMatch(/^BK-[0-9A-Z]{8}$/);
      expect(a).not.toBe(b);
      expect(a).not.toMatch(/[ILOU]/);
      expect(a).not.toMatch(/^FP-/);
    });
  });

  describe("normalizeTimezone / resolveBusinessTimezone", () => {
    it("accepts real IANA zones", () => {
      expect(normalizeTimezone("Africa/Kampala")).toBe("Africa/Kampala");
      expect(normalizeTimezone("America/New_York")).toBe("America/New_York");
      expect(normalizeTimezone("UTC")).toBe("UTC");
    });

    it("rejects junk without throwing", () => {
      for (const bad of ["Mars/Olympus", "+03:00", "UTC+3", "", "  ", "US", 42, null, undefined, {}, "x".repeat(65)]) {
        expect(normalizeTimezone(bad)).toBeNull();
      }
    });

    it("falls back to UTC for missing zones", () => {
      expect(resolveBusinessTimezone(null)).toBe("UTC");
      expect(resolveBusinessTimezone(undefined)).toBe("UTC");
      expect(resolveBusinessTimezone("nope")).toBe("UTC");
      expect(resolveBusinessTimezone("Europe/Paris")).toBe("Europe/Paris");
    });
  });

  describe("zonedWallTime", () => {
    it("resolves wall time in the business zone", () => {
      // 2026-01-15 is a Thursday. 12:00Z == 15:00 in Kampala (UTC+3).
      const wall = zonedWallTime(new Date("2026-01-15T12:00:00.000Z"), "Africa/Kampala");
      expect(wall).toMatchObject({ year: 2026, month: 1, day: 15, dayOfWeek: 4, hour: 15, minute: 0 });
    });

    it("handles DST offsets", () => {
      // New York: EST (UTC-5) in January, EDT (UTC-4) in July.
      const jan = zonedWallTime(new Date("2026-01-15T12:00:00.000Z"), "America/New_York");
      const jul = zonedWallTime(new Date("2026-07-15T12:00:00.000Z"), "America/New_York");
      expect(jan).toMatchObject({ hour: 7 });
      expect(jul).toMatchObject({ hour: 8 });
    });

    it("rejects bad input without throwing", () => {
      expect(zonedWallTime(new Date("nope"), "UTC")).toBeNull();
      expect(zonedWallTime("2026-01-01" as any, "UTC")).toBeNull();
    });
  });

  describe("zonedTimeToUtc", () => {
    it("round-trips ordinary wall times", () => {
      const utc = zonedTimeToUtc(2026, 1, 15, 15, 0, "Africa/Kampala");
      expect(utc?.toISOString()).toBe("2026-01-15T12:00:00.000Z");
    });

    it("returns null for spring-forward gaps instead of inventing time", () => {
      // 2026-03-08 02:30 does not exist in America/New_York.
      expect(zonedTimeToUtc(2026, 3, 8, 2, 30, "America/New_York")).toBeNull();
      // …but the surrounding hours still resolve.
      expect(zonedTimeToUtc(2026, 3, 8, 1, 30, "America/New_York")).not.toBeNull();
      expect(zonedTimeToUtc(2026, 3, 8, 3, 30, "America/New_York")).not.toBeNull();
    });

    it("rejects out-of-range components", () => {
      expect(zonedTimeToUtc(2026, 13, 1, 0, 0, "UTC")).toBeNull();
      expect(zonedTimeToUtc(2026, 1, 1, 24, 0, "UTC")).toBeNull();
    });
  });

  describe("parseBookingInstant / validateBookingWindow", () => {
    const now = new Date("2026-01-01T00:00:00.000Z");

    it("parses ISO instants, rejects junk", () => {
      expect(parseBookingInstant("2026-02-01T10:00:00.000Z")?.toISOString()).toBe("2026-02-01T10:00:00.000Z");
      expect(parseBookingInstant("tomorrow at noon")).toBeNull();
      expect(parseBookingInstant("")).toBeNull();
      expect(parseBookingInstant(null)).toBeNull();
      expect(parseBookingInstant(42)).toBeNull();
    });

    it("derives endAt from duration and enforces policy", () => {
      const ok = validateBookingWindow(new Date("2026-02-01T10:00:00.000Z"), 60, now);
      expect(ok.ok).toBe(true);
      expect(ok.endAt?.toISOString()).toBe("2026-02-01T11:00:00.000Z");
      expect(validateBookingWindow(new Date("2025-12-31T10:00:00.000Z"), 60, now).ok).toBe(false);
      expect(validateBookingWindow(now, 60, now).ok).toBe(false);
      expect(validateBookingWindow(new Date("2026-02-01T10:00:00.000Z"), 0, now).ok).toBe(false);
      expect(validateBookingWindow(new Date("2026-02-01T10:00:00.000Z"), 2000, now).ok).toBe(false);
    });

    it("enforces the booking horizon", () => {
      const far = new Date(now.getTime() + (BOOKING_LIMITS.horizonDays + 1) * 24 * 60 * 60 * 1000);
      expect(validateBookingWindow(far, 60, now).ok).toBe(false);
    });
  });

  describe("rangesOverlap / hasConflict", () => {
    it("detects half-open overlap", () => {
      expect(rangesOverlap(10, 20, 15, 25)).toBe(true);
      expect(rangesOverlap(10, 20, 20, 30)).toBe(false); // back-to-back is fine
      expect(rangesOverlap(10, 20, 0, 10)).toBe(false);
      expect(rangesOverlap(10, 20, 5, 30)).toBe(true);
    });

    it("ignores terminal bookings, honors blocking ones", () => {
      const at = (s: string, e: string, status: string) => ({
        startAt: new Date(s),
        endAt: new Date(e),
        status,
      });
      const window = { s: new Date("2026-02-01T10:00:00Z"), e: new Date("2026-02-01T11:00:00Z") };
      expect(
        hasConflict(window.s, window.e, [at("2026-02-01T10:30:00Z", "2026-02-01T11:30:00Z", "CONFIRMED")])
      ).toBe(true);
      expect(
        hasConflict(window.s, window.e, [at("2026-02-01T10:30:00Z", "2026-02-01T11:30:00Z", "REQUESTED")])
      ).toBe(true);
      for (const terminal of ["COMPLETED", "CANCELLED", "NO_SHOW"]) {
        expect(
          hasConflict(window.s, window.e, [at("2026-02-01T10:30:00Z", "2026-02-01T11:30:00Z", terminal)])
        ).toBe(false);
      }
      expect(isTerminalBookingStatus("COMPLETED")).toBe(true);
      expect(isBlockingBookingStatus("REQUESTED")).toBe(true);
      expect(isBlockingBookingStatus("CANCELLED")).toBe(false);
    });
  });

  describe("windowWithinHours", () => {
    const hours = { dayOfWeek: 1, openMinutes: 540, closeMinutes: 1020, isClosed: false }; // Mon 9–17 UTC

    it("accepts windows inside hours", () => {
      const r = windowWithinHours(
        new Date("2026-01-19T10:00:00.000Z"),
        new Date("2026-01-19T11:00:00.000Z"),
        "UTC",
        hours
      );
      expect(r.ok).toBe(true);
    });

    it("rejects outside, closed, and overnight windows", () => {
      expect(
        windowWithinHours(
          new Date("2026-01-19T08:00:00.000Z"),
          new Date("2026-01-19T09:00:00.000Z"),
          "UTC",
          hours
        ).ok
      ).toBe(false);
      expect(
        windowWithinHours(
          new Date("2026-01-19T10:00:00.000Z"),
          new Date("2026-01-19T11:00:00.000Z"),
          "UTC",
          { ...hours, isClosed: true }
        ).ok
      ).toBe(false);
      expect(windowWithinHours(new Date("2026-01-19T10:00:00.000Z"), new Date("2026-01-19T11:00:00.000Z"), "UTC", null).ok).toBe(false);
      // 2026-01-19 is a Monday; crossing midnight must fail, not split.
      expect(
        windowWithinHours(
          new Date("2026-01-19T23:30:00.000Z"),
          new Date("2026-01-20T00:30:00.000Z"),
          "UTC",
          hours
        ).ok
      ).toBe(false);
    });
  });

  describe("computeDaySlots", () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    const base = {
      date: "2026-01-19", // a Monday
      timeZone: "UTC",
      durationMinutes: 60,
      hours: { dayOfWeek: 1, openMinutes: 540, closeMinutes: 1020, isClosed: false },
      existing: [] as { startAt: Date; endAt: Date; status: string }[],
      now,
    };

    it("steps by duration across open hours", () => {
      const slots = computeDaySlots(base);
      expect(slots).toHaveLength(8);
      expect(slots[0].startAt).toBe("2026-01-19T09:00:00.000Z");
      expect(slots[7]).toMatchObject({
        startAt: "2026-01-19T16:00:00.000Z",
        endAt: "2026-01-19T17:00:00.000Z",
      });
    });

    it("removes conflicting starts, keeps back-to-back", () => {
      const slots = computeDaySlots({
        ...base,
        existing: [
          { startAt: new Date("2026-01-19T10:00:00.000Z"), endAt: new Date("2026-01-19T11:00:00.000Z"), status: "CONFIRMED" },
          { startAt: new Date("2026-01-19T12:00:00.000Z"), endAt: new Date("2026-01-19T13:00:00.000Z"), status: "CANCELLED" },
        ],
      });
      const starts = slots.map((s) => s.startAt);
      expect(starts).not.toContain("2026-01-19T10:00:00.000Z");
      expect(starts).toContain("2026-01-19T11:00:00.000Z");
      expect(starts).toContain("2026-01-19T12:00:00.000Z");
      expect(slots).toHaveLength(7);
    });

    it("drops past starts and closed days", () => {
      expect(
        computeDaySlots({ ...base, now: new Date("2026-01-19T12:00:00.000Z") }).map((s) => s.startAt)[0]
      ).toBe("2026-01-19T13:00:00.000Z");
      expect(computeDaySlots({ ...base, hours: { ...base.hours, isClosed: true } })).toEqual([]);
      expect(computeDaySlots({ ...base, hours: null })).toEqual([]);
      expect(computeDaySlots({ ...base, date: "19-01-2026" })).toEqual([]);
    });
  });

  describe("validateWeekHoursInput", () => {
    const week = [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
      dayOfWeek,
      openMinutes: 540,
      closeMinutes: 1020,
      isClosed: dayOfWeek === 0,
    }));

    it("accepts a full valid week", () => {
      const r = validateWeekHoursInput({ hours: week });
      expect(r.ok).toBe(true);
      expect(r.value).toHaveLength(7);
    });

    it("rejects partial, duplicate, and inverted weeks", () => {
      expect(validateWeekHoursInput({ hours: week.slice(0, 6) }).ok).toBe(false);
      expect(validateWeekHoursInput({ hours: [...week.slice(1), week[1]] }).ok).toBe(false);
      expect(
        validateWeekHoursInput({
          hours: week.map((d) => (d.dayOfWeek === 1 ? { ...d, openMinutes: 1020, closeMinutes: 540 } : d)),
        }).ok
      ).toBe(false);
      expect(validateWeekHoursInput({}).ok).toBe(false);
    });
  });

  describe("parseDurationMinutes", () => {
    it("distinguishes absent, null, value, and invalid", () => {
      expect(parseDurationMinutes(undefined)).toEqual({ kind: "absent" });
      expect(parseDurationMinutes(null)).toEqual({ kind: "null" });
      expect(parseDurationMinutes(30)).toEqual({ kind: "value", minutes: 30 });
      expect(parseDurationMinutes("45").kind).toBe("value");
      for (const bad of [0, -5, 1.5, 2000, "soon", NaN, {}]) {
        expect(parseDurationMinutes(bad).kind).toBe("invalid");
      }
    });
  });

  describe("cleanBookingNote", () => {
    it("bounds and trims notes", () => {
      expect(cleanBookingNote("  call  me ")).toBe("call me");
      expect(cleanBookingNote("")).toBeNull();
      expect(cleanBookingNote(null)).toBeNull();
      expect(cleanBookingNote("x".repeat(600))?.length).toBe(500);
    });
  });

  describe("toPublicBooking", () => {
    const row = {
      id: "b1",
      bookingNumber: "BK-ABCDEFGH",
      status: "REQUESTED",
      serviceName: "Fade",
      catalogItemId: "i1",
      startAt: new Date("2026-02-01T10:00:00.000Z"),
      endAt: new Date("2026-02-01T11:00:00.000Z"),
      timezone: "Africa/Kampala",
      customerNote: "short back",
      businessNote: null,
      cancelReason: null,
      createdAt: new Date("2026-01-02T00:00:00.000Z"),
      updatedAt: new Date("2026-01-02T00:00:00.000Z"),
      customer: { id: "c1", username: "pat", avatar: null, email: "pat@x.com" },
      businessOwner: {
        id: "u-a",
        username: "ada",
        avatar: null,
        isVerified: true,
        email: "ada@x.com",
        businessProfile: { businessName: "Ada Salon" },
      },
      clientKey: "opaque-key",
    };

    it("exposes exactly the allowlist with UTC ISO times", () => {
      const out = toPublicBooking(row);
      expect(Object.keys(out).sort()).toEqual(
        ["id", "bookingNumber", "status", "serviceName", "catalogItemId", "startAt", "endAt", "timezone", "customerNote", "businessNote", "cancelReason", "createdAt", "updatedAt", "business", "customer"].sort()
      );
      expect(out.startAt).toBe("2026-02-01T10:00:00.000Z");
      expect(out.timezone).toBe("Africa/Kampala");
      expect(out.business).toEqual({
        userId: "u-a",
        businessName: "Ada Salon",
        username: "ada",
        avatar: null,
        isVerified: true,
      });
    });

    it("never leaks emails or idempotency keys", () => {
      const text = JSON.stringify(toPublicBooking(row));
      expect(text).not.toContain("pat@x.com");
      expect(text).not.toContain("ada@x.com");
      expect(text).not.toContain("opaque-key");
    });
  });
});
