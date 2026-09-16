import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import TransactionContextCard from "../components/TransactionContextCard";
import OrdersView from "../components/OrdersView";
import BookingsView from "../components/BookingsView";
import BusinessBookingsView from "../components/BusinessBookingsView";
import { chatsApi, orderApi, bookingApi, businessBookingApi } from "../lib/api";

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
  status: "PROCESSING",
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
  status: "CONFIRMED",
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

describe("TransactionContextCard", () => {
  it("renders ORDER context with reference, live status, and total", () => {
    const onView = vi.fn();
    render(<TransactionContextCard context={{ kind: "order", item: order }} onView={onView} />);
    expect(screen.getByLabelText("Order context: FP-ABCDEFGH")).toBeInTheDocument();
    expect(screen.getByText("FP-ABCDEFGH")).toBeInTheDocument();
    expect(screen.getByText("Processing")).toBeInTheDocument();
    expect(screen.getByText("USD 50.00")).toBeInTheDocument();
    expect(screen.getByText("Ada Salon")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "View order FP-ABCDEFGH" }));
    expect(onView).toHaveBeenCalledWith({ kind: "order", item: order });
  });

  it("renders BOOKING context with timezone-qualified time", () => {
    const onView = vi.fn();
    render(<TransactionContextCard context={{ kind: "booking", item: booking }} onView={onView} />);
    expect(screen.getByLabelText("Booking context: BK-ABCDEFGH")).toBeInTheDocument();
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
    // Time plus explicit zone — never a bare device-local time.
    expect(screen.getByText(/\(UTC\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "View booking BK-ABCDEFGH" }));
    expect(onView).toHaveBeenCalledWith({ kind: "booking", item: booking });
  });

  it("distinguishes ORDER vs BOOKING visually by label", () => {
    const { unmount } = render(<TransactionContextCard context={{ kind: "order", item: order }} onView={() => {}} />);
    expect(screen.getByText("Order", { selector: "span" })).toBeInTheDocument();
    unmount();
    render(<TransactionContextCard context={{ kind: "booking", item: booking }} onView={() => {}} />);
    expect(screen.getByText("Booking", { selector: "span" })).toBeInTheDocument();
  });
});

describe("detail → chat context wiring", () => {
  it("Order detail passes the order id as chat context", async () => {
    vi.spyOn(orderApi, "list").mockResolvedValue([order]);
    vi.spyOn(orderApi, "get").mockResolvedValue(order);
    const onChat = vi.fn();
    render(<OrdersView layout="embedded" onChat={onChat} />);
    fireEvent.click(await screen.findByRole("button", { name: /Open order FP-ABCDEFGH/ }));
    await screen.findByText("Chat with business");
    fireEvent.click(screen.getByRole("button", { name: "Chat with business" }));
    expect(onChat).toHaveBeenCalledWith(
      { id: "u-a", username: "ada", avatar: null },
      { kind: "order", id: "o1" }
    );
  });

  it("Booking detail passes the booking id as chat context", async () => {
    vi.spyOn(bookingApi, "list").mockResolvedValue([booking]);
    vi.spyOn(bookingApi, "get").mockResolvedValue(booking);
    const onChat = vi.fn();
    render(<BookingsView layout="embedded" onChat={onChat} />);
    fireEvent.click(await screen.findByRole("button", { name: /BK-ABCDEFGH/ }));
    await screen.findByText("Chat");
    fireEvent.click(screen.getByRole("button", { name: "Chat" }));
    expect(onChat).toHaveBeenCalledWith(
      { id: "u-a", username: "ada", avatar: null },
      { kind: "booking", id: "b1" }
    );
  });

  it("business booking detail passes context when messaging the customer", async () => {
    vi.spyOn(businessBookingApi, "list").mockResolvedValue([booking]);
    vi.spyOn(businessBookingApi, "get").mockResolvedValue(booking);
    const onChat = vi.fn();
    render(<BusinessBookingsView onChat={onChat} />);
    fireEvent.click(await screen.findByRole("button", { name: /BK-ABCDEFGH/ }));
    await screen.findByText("Message customer");
    fireEvent.click(screen.getByRole("button", { name: "Message customer" }));
    expect(onChat).toHaveBeenCalledWith(
      { id: "c1", username: "pat", avatar: null },
      { kind: "booking", id: "b1" }
    );
  });
});

describe("context chat API", () => {
  it("exposes order/booking context endpoints", () => {
    expect(typeof chatsApi.orderContext).toBe("function");
    expect(typeof chatsApi.bookingContext).toBe("function");
  });
});
