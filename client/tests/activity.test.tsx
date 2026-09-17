import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ActivityView from "../components/ActivityView";
import BusinessActivitySummary from "../components/BusinessActivitySummary";
import { activityApi } from "../lib/api";

vi.mock("../context/DeviceContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../context/DeviceContext")>();
  return { ...actual, useDeviceContext: () => ({ isMobile: false }) };
});

beforeEach(() => {
  vi.restoreAllMocks();
});

const order: any = {
  id: "o1",
  orderNumber: "FP-ABCDEFGH",
  status: "PENDING",
  currency: "USD",
  subtotalCents: 5000,
  totalCents: 5000,
  customerNote: null,
  createdAt: "2026-02-01T10:00:00.000Z",
  updatedAt: "2026-02-02T10:00:00.000Z",
  business: { userId: "u-a", businessName: "Ada Salon", username: "ada", avatar: null, isVerified: false },
  customer: { id: "c1", username: "pat", avatar: null },
  items: [],
  itemCount: 0,
  payment: null,
};

const booking: any = {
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
  business: { userId: "u-a", businessName: "Ada Salon", username: "ada", avatar: null, isVerified: false },
  customer: { id: "c1", username: "pat", avatar: null },
};

const payload = {
  counts: { activeOrders: 1, upcomingBookings: 1, awaitingBusiness: 2 },
  feed: [
    { kind: "booking", sortKey: 3, cancelable: true, businessNext: ["CONFIRMED"], item: booking },
    { kind: "order", sortKey: 2, cancelable: true, businessNext: ["CONFIRMED"], item: order },
  ],
};

describe("ActivityView (customer hub)", () => {
  it("renders one merged feed with type badges and live statuses", async () => {
    vi.spyOn(activityApi, "get").mockResolvedValue(payload);
    render(<ActivityView layout="embedded" />);
    expect(await screen.findByText("FP-ABCDEFGH · USD 50.00")).toBeInTheDocument();
    expect(screen.getByText(/BK-ABCDEFGH/)).toBeInTheDocument();
    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(screen.getByText("Requested")).toBeInTheDocument();
    expect(screen.getByText(/awaiting a business response/)).toBeInTheDocument();
  });

  it("derives the order payment label from the actual attempt state", async () => {
    const paidOrder = {
      ...order,
      payment: { status: "SUCCEEDED", updatedAt: "2026-01-03T00:00:00.000Z", completedAt: "2026-01-03T00:00:00.000Z" },
    };
    vi.spyOn(activityApi, "get").mockResolvedValue({
      counts: { activeOrders: 1, upcomingBookings: 0, awaitingBusiness: 0 },
      feed: [{ kind: "order", sortKey: 2, cancelable: false, businessNext: [], item: paidOrder }],
    });
    render(<ActivityView layout="embedded" />);
    expect(await screen.findByText("FP-ABCDEFGH · USD 50.00 · Payment: Succeeded")).toBeInTheDocument();
    // No payment tab/type is introduced: still order + booking only.
    expect(screen.getByRole("tab", { name: "Orders" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Bookings" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /payment/i })).toBeNull();
  });

  it("filters by segment without refetching", async () => {
    const get = vi.spyOn(activityApi, "get").mockResolvedValue(payload);
    render(<ActivityView layout="embedded" />);
    await screen.findByText("FP-ABCDEFGH · USD 50.00");
    expect(get).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("tab", { name: "Orders" }));
    expect(screen.queryByText(/BK-ABCDEFGH/)).toBeNull();
    expect(screen.getByText("FP-ABCDEFGH · USD 50.00")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Bookings" }));
    expect(screen.queryByText("FP-ABCDEFGH · USD 50.00")).toBeNull();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("deep-links into existing detail views and chats with context", async () => {
    vi.spyOn(activityApi, "get").mockResolvedValue(payload);
    const onViewOrder = vi.fn();
    const onViewBooking = vi.fn();
    const onChat = vi.fn();
    render(
      <ActivityView layout="embedded" onViewOrder={onViewOrder} onViewBooking={onViewBooking} onChat={onChat} />
    );
    await screen.findByText("FP-ABCDEFGH · USD 50.00");
    fireEvent.click(screen.getByRole("button", { name: "Open order details" }));
    expect(onViewOrder).toHaveBeenCalledWith("o1");
    fireEvent.click(screen.getByRole("button", { name: "Open booking details" }));
    expect(onViewBooking).toHaveBeenCalledWith("b1");
    const chats = screen.getAllByRole("button", { name: /Message Ada Salon/ });
    fireEvent.click(chats[0]);
    expect(onChat).toHaveBeenCalledWith(
      { id: "u-a", username: "ada", avatar: null },
      { kind: "booking", id: "b1" }
    );
  });

  it("shows honest empty and error states with retry", async () => {
    vi.spyOn(activityApi, "get").mockResolvedValue({ counts: { activeOrders: 0, upcomingBookings: 0, awaitingBusiness: 0 }, feed: [] });
    const { unmount } = render(<ActivityView layout="embedded" />);
    expect(await screen.findByText("Nothing here yet")).toBeInTheDocument();
    unmount();
    const get = vi.spyOn(activityApi, "get").mockRejectedValueOnce(new Error("offline"));
    render(<ActivityView layout="embedded" />);
    expect(await screen.findByText("offline")).toBeInTheDocument();
    get.mockResolvedValueOnce(payload as any);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("FP-ABCDEFGH · USD 50.00")).toBeInTheDocument();
  });

  it("never implies payment", async () => {
    vi.spyOn(activityApi, "get").mockResolvedValue(payload);
    render(<ActivityView layout="embedded" />);
    await screen.findByText("FP-ABCDEFGH · USD 50.00");
    expect(screen.queryByText(/Paid/i)).toBeNull();
  });
});

describe("BusinessActivitySummary", () => {
  it("renders real counts", async () => {
    vi.spyOn(activityApi, "business").mockResolvedValue({
      counts: { activeOrders: 2, upcomingBookings: 3, awaitingBusiness: 1 },
      feed: [],
    });
    render(<BusinessActivitySummary />);
    expect(await screen.findByText("Active orders")).toBeInTheDocument();
    expect(screen.getByText("Upcoming bookings")).toBeInTheDocument();
    expect(screen.getByText("Awaiting you")).toBeInTheDocument();
  });

  it("stays silent on empty workload or failed fetch", async () => {
    vi.spyOn(activityApi, "business").mockResolvedValue({
      counts: { activeOrders: 0, upcomingBookings: 0, awaitingBusiness: 0 },
      feed: [],
    });
    const { container, unmount } = render(<BusinessActivitySummary />);
    await new Promise((r) => setTimeout(r, 50));
    expect(container.textContent).toBe("");
    unmount();
    vi.spyOn(activityApi, "business").mockRejectedValue(new Error("offline"));
    const second = render(<BusinessActivitySummary />);
    await new Promise((r) => setTimeout(r, 50));
    expect(second.container.textContent).toBe("");
    second.unmount();
  });
});
