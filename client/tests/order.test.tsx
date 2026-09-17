import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import OrdersView from "../components/OrdersView";
import BusinessOrdersView from "../components/BusinessOrdersView";
import CartView from "../components/CartView";
import { orderApi, businessOrderApi, cartApi, orderPaymentApi } from "../lib/api";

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
  customerNote: "Call when ready.",
  createdAt: "2026-01-02T10:00:00.000Z",
  updatedAt: "2026-01-02T10:00:00.000Z",
  business: { userId: "u-a", businessName: "Ada Salon", username: "ada", avatar: null, isVerified: false },
  customer: { id: "c1", username: "pat", avatar: null },
  items: [
    {
      id: "ol1",
      name: "Fade",
      kind: "SERVICE",
      description: null,
      unitPriceCents: 2500,
      currency: "USD",
      quantity: 2,
      lineTotalCents: 5000,
      categoryName: "Hair",
    },
  ],
  itemCount: 2,
};

describe("OrdersView (customer)", () => {
  it("lists orders with reference, status and total", async () => {
    vi.spyOn(orderApi, "list").mockResolvedValue([order]);
    render(<OrdersView layout="embedded" onChat={() => {}} />);
    expect(await screen.findByRole("button", { name: /Open order FP-ABCDEFGH/ })).toBeInTheDocument();
    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(screen.getByText("USD 50.00")).toBeInTheDocument();
  });

  it("shows an honest empty state", async () => {
    vi.spyOn(orderApi, "list").mockResolvedValue([]);
    render(<OrdersView layout="embedded" onChat={() => {}} />);
    expect(await screen.findByText("No orders yet.")).toBeInTheDocument();
  });

  it("opens detail with snapshots, timeline, live payment section and cancel", async () => {
    vi.spyOn(orderApi, "list").mockResolvedValue([order]);
    vi.spyOn(orderApi, "get").mockResolvedValue(order);
    vi.spyOn(orderPaymentApi, "get").mockResolvedValue({ attempt: null, payable: true });
    const cancel = vi.spyOn(orderApi, "cancel").mockResolvedValue({ ...order, status: "CANCELLED" });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<OrdersView layout="embedded" onChat={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: /Open order FP-ABCDEFGH/ }));
    expect(await screen.findByText("Call when ready.")).toBeInTheDocument();
    // Live payment section backed by the payment domain (not started here).
    expect(await screen.findByRole("button", { name: /Pay USD 50.00/ })).toBeInTheDocument();
    expect(screen.queryByText("Payment succeeded")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cancel this order" }));
    expect(cancel).toHaveBeenCalledWith("o1");
    expect(await screen.findByText("Cancelled")).toBeInTheDocument();
  });

  it("chats with the business from an order", async () => {
    vi.spyOn(orderApi, "list").mockResolvedValue([order]);
    vi.spyOn(orderApi, "get").mockResolvedValue(order);
    const onChat = vi.fn();
    render(<OrdersView layout="embedded" onChat={onChat} />);
    fireEvent.click(await screen.findByRole("button", { name: /Open order FP-ABCDEFGH/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Chat with business" }));
    expect(onChat).toHaveBeenCalledWith(
      { id: "u-a", username: "ada", avatar: null },
      { kind: "order", id: "o1" }
    );
  });
});

describe("BusinessOrdersView (owner)", () => {
  it("lists incoming orders and advances status along the valid path", async () => {
    vi.spyOn(businessOrderApi, "list").mockResolvedValue([order]);
    vi.spyOn(businessOrderApi, "get").mockResolvedValue(order);
    const setStatus = vi.spyOn(businessOrderApi, "setStatus").mockResolvedValue({ ...order, status: "CONFIRMED" });
    render(<BusinessOrdersView onChat={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: /Open order FP-ABCDEFGH/ }));
    expect(await screen.findByText("Call when ready.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirm order" }));
    expect(setStatus).toHaveBeenCalledWith("o1", "CONFIRMED");
    expect(await screen.findByText("Confirmed")).toBeInTheDocument();
  });

  it("never offers invalid transitions", async () => {
    vi.spyOn(businessOrderApi, "list").mockResolvedValue([{ ...order, status: "COMPLETED" }]);
    vi.spyOn(businessOrderApi, "get").mockResolvedValue({ ...order, status: "COMPLETED" });
    render(<BusinessOrdersView onChat={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: /Open order FP-ABCDEFGH/ }));
    await screen.findByText("Completed — kept for your records.");
    expect(screen.queryByRole("button", { name: /Confirm order|Mark ready|Cancel order/ })).toBeNull();
  });

  it("shows an honest empty queue", async () => {
    vi.spyOn(businessOrderApi, "list").mockResolvedValue([]);
    render(<BusinessOrdersView onChat={() => {}} />);
    expect(await screen.findByText("No orders yet.")).toBeInTheDocument();
  });

  it("shows authoritative payment state without payment actions", async () => {
    const paid = {
      ...order,
      payment: { status: "SUCCEEDED", updatedAt: "2026-01-03T00:00:00.000Z", completedAt: "2026-01-03T00:00:00.000Z" },
    };
    vi.spyOn(businessOrderApi, "list").mockResolvedValue([paid]);
    vi.spyOn(businessOrderApi, "get").mockResolvedValue(paid);
    render(<BusinessOrdersView onChat={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: /Open order FP-ABCDEFGH/ }));
    // State + persisted timestamp from the DTO, read-only: no Pay, no
    // verify, no retry controls exist on the business side.
    expect(await screen.findByLabelText("Payment state: Succeeded")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pay|Try again|Check for updates/ })).toBeNull();
  });

  it("shows Not started when the DTO carries no payment", async () => {
    vi.spyOn(businessOrderApi, "list").mockResolvedValue([{ ...order, payment: null }]);
    vi.spyOn(businessOrderApi, "get").mockResolvedValue({ ...order, payment: null });
    render(<BusinessOrdersView onChat={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: /Open order FP-ABCDEFGH/ }));
    expect(await screen.findByLabelText("Payment state: Not started")).toBeInTheDocument();
  });
});

describe("CartView place order", () => {
  const cart: any = {
    id: "cart-1",
    itemCount: 1,
    lineCount: 1,
    subtotal: 25,
    groups: [
      {
        owner: { userId: "u-a", businessName: "Ada Salon", username: "ada", avatar: null, isVerified: false },
        lines: [
          {
            id: "l1",
            catalogItemId: "i1",
            name: "Fade",
            kind: "SERVICE",
            quantity: 1,
            price: 25,
            currency: "USD",
            imageUrl: null,
            category: null,
            available: true,
          },
        ],
        groupSubtotal: 25,
      },
    ],
  };

  it("creates real orders and confirms without payment language", async () => {
    vi.spyOn(cartApi, "get").mockResolvedValue(cart);
    const create = vi.spyOn(orderApi, "create").mockResolvedValue({
      orders: [{ orderNumber: "FP-ABCDEFGH", business: { businessName: "Ada Salon" }, totalCents: 2500, currency: "USD" }],
    });
    render(<CartView onBack={() => {}} onBrowse={() => {}} />);
    await screen.findByText("Fade");
    fireEvent.change(screen.getByLabelText(/Note for the business/), { target: { value: "Call me" } });
    fireEvent.click(screen.getByRole("button", { name: "Place order" }));
    expect(create).toHaveBeenCalledWith("Call me", expect.any(String));
    expect(await screen.findByText("Order created.")).toBeInTheDocument();
    expect(screen.getByText(/FP-ABCDEFGH/)).toBeInTheDocument();
    expect(screen.queryByText(/Payment successful|Paid|Purchase complete/i)).toBeNull();
  });

  it("keeps the cart intact and names the problem on failure", async () => {
    vi.spyOn(cartApi, "get").mockResolvedValue(cart);
    vi.spyOn(orderApi, "create").mockRejectedValue(new Error('"Pomade" is no longer available.'));
    render(<CartView onBack={() => {}} onBrowse={() => {}} />);
    await screen.findByText("Fade");
    fireEvent.click(screen.getByRole("button", { name: "Place order" }));
    expect(await screen.findByText('"Pomade" is no longer available.')).toBeInTheDocument();
    expect(screen.getByText("Fade")).toBeInTheDocument();
  });
});
