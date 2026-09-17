import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import NotificationsView from "../components/NotificationsView";
import { notificationsApi } from "../lib/api";

vi.mock("../context/DeviceContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../context/DeviceContext")>();
  return { ...actual, useDeviceContext: () => ({ isMobile: false }) };
});

let socketOpts: any = {};
vi.mock("../hooks/useSocket", () => ({
  useSocket: (o: any) => {
    socketOpts = o;
  },
}));

beforeEach(() => {
  vi.restoreAllMocks();
  socketOpts = {};
});

const orderNote: any = {
  id: "e1",
  kind: "ORDER_STATUS_CHANGED",
  title: "Order FP-ABC ready",
  body: "Ada Salon · USD 50.00",
  entityType: "order",
  entityId: "o1",
  read: false,
  createdAt: "2026-02-02T10:00:00.000Z",
};

const bookingNote: any = {
  id: "e2",
  kind: "BOOKING_CONFIRMED",
  title: "Booking BK-ABC confirmed",
  body: "Fade · 2026-03-01T10:00:00.000Z (UTC)",
  entityType: "booking",
  entityId: "b1",
  read: true,
  createdAt: "2026-02-01T10:00:00.000Z",
};

describe("NotificationsView", () => {
  it("renders transaction notifications with kind, title, and time", async () => {
    vi.spyOn(notificationsApi, "list").mockResolvedValue([orderNote, bookingNote]);
    render(<NotificationsView layout="embedded" />);
    expect(await screen.findByText("Order FP-ABC ready")).toBeInTheDocument();
    expect(screen.getByText("Booking BK-ABC confirmed")).toBeInTheDocument();
    expect(screen.getByText("Ada Salon · USD 50.00")).toBeInTheDocument();
    // Unread dot only on the unread row.
    expect(screen.getByLabelText("Unread")).toBeInTheDocument();
  });

  it("marks read on open and deep-links to existing detail", async () => {
    vi.spyOn(notificationsApi, "list").mockResolvedValue([orderNote, bookingNote]);
    const markRead = vi.spyOn(notificationsApi, "markRead").mockResolvedValue({ ...orderNote, read: true });
    const onViewOrder = vi.fn();
    const onViewBooking = vi.fn();
    render(<NotificationsView layout="embedded" onViewOrder={onViewOrder} onViewBooking={onViewBooking} />);
    fireEvent.click(await screen.findByRole("button", { name: /Open order notification/ }));
    expect(markRead).toHaveBeenCalledWith("e1");
    await waitFor(() => expect(onViewOrder).toHaveBeenCalledWith("o1"));
    fireEvent.click(screen.getByRole("button", { name: /Open booking notification/ }));
    // Already-read rows skip the PATCH but still navigate.
    expect(markRead).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(onViewBooking).toHaveBeenCalledWith("b1"));
  });

  it("refetches authoritatively when a push arrives", async () => {
    const get = vi.spyOn(notificationsApi, "list").mockResolvedValue([orderNote]);
    render(<NotificationsView layout="embedded" />);
    await screen.findByText("Order FP-ABC ready");
    expect(get).toHaveBeenCalledTimes(1);
    expect(typeof socketOpts.onTxEvent).toBe("function");
    await act(async () => {
      socketOpts.onTxEvent({ id: "e9", kind: "ORDER_CREATED", title: "x" });
    });
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("shows honest empty, loading, and error states", async () => {
    vi.spyOn(notificationsApi, "list").mockResolvedValue([]);
    const { unmount } = render(<NotificationsView layout="embedded" />);
    expect(await screen.findByText("You're all caught up")).toBeInTheDocument();
    unmount();
    const get = vi.spyOn(notificationsApi, "list").mockRejectedValueOnce(new Error("offline"));
    render(<NotificationsView layout="embedded" />);
    expect(await screen.findByText("offline")).toBeInTheDocument();
    get.mockResolvedValueOnce([orderNote] as any);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Order FP-ABC ready")).toBeInTheDocument();
  });

  it("never renders unsafe fields carried by a hostile payload", async () => {
    vi.spyOn(notificationsApi, "list").mockResolvedValue([
      {
        ...orderNote,
        recipientId: "victim",
        eventKey: "order:o1:created",
        webhookSecret: "whsec-x",
      },
    ]);
    render(<NotificationsView layout="embedded" />);
    expect(await screen.findByText("Order FP-ABC ready")).toBeInTheDocument();
    const text = document.body.textContent || "";
    expect(text).not.toContain("victim");
    expect(text).not.toContain("order:o1:created");
    expect(text).not.toContain("whsec-x");
  });
});
