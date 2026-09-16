import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import CartView from "../components/CartView";
import CatalogItemDetail from "../components/CatalogItemDetail";
import { cartApi } from "../lib/api";
import type { CartDto } from "../lib/types";

vi.mock("../context/DeviceContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../context/DeviceContext")>();
  return { ...actual, useDeviceContext: () => ({ isMobile: false }) };
});

beforeEach(() => {
  vi.restoreAllMocks();
});

const cart: CartDto = {
  id: "cart-1",
  itemCount: 3,
  lineCount: 2,
  subtotal: 60,
  groups: [
    {
      owner: { userId: "u-a", businessName: "Ada Salon", username: "ada", avatar: null, isVerified: false },
      lines: [
        {
          id: "l1",
          catalogItemId: "i1",
          name: "Fade",
          kind: "SERVICE",
          quantity: 2,
          price: 25,
          currency: "USD",
          imageUrl: null,
          category: { id: "c1", name: "Hair" },
          available: true,
        },
      ],
      groupSubtotal: 50,
    },
    {
      owner: { userId: "u-b", businessName: "Bob Cafe", username: "bob", avatar: null, isVerified: false },
      lines: [
        {
          id: "l2",
          catalogItemId: "i2",
          name: "Beans",
          kind: "PRODUCT",
          quantity: 1,
          price: 10,
          currency: "USD",
          imageUrl: null,
          category: null,
          available: false,
        },
      ],
      groupSubtotal: 0,
    },
  ],
};

const renderCart = (props: Partial<React.ComponentProps<typeof CartView>> = {}) =>
  render(<CartView onBack={() => {}} onBrowse={() => {}} {...props} />);

describe("CartView", () => {
  it("groups lines by business with honest totals", async () => {
    vi.spyOn(cartApi, "get").mockResolvedValue(cart);
    renderCart();
    expect(await screen.findByText("Ada Salon")).toBeInTheDocument();
    expect(screen.getByText("Bob Cafe")).toBeInTheDocument();
    expect(screen.getByText("USD 60.00")).toBeInTheDocument();
    expect(screen.getByText("Estimated subtotal")).toBeInTheDocument();
  });

  it("marks unavailable lines without deleting them", async () => {
    vi.spyOn(cartApi, "get").mockResolvedValue(cart);
    renderCart();
    expect(await screen.findByText("Unavailable")).toBeInTheDocument();
    expect(screen.getByText("No longer listed")).toBeInTheDocument();
  });

  it("steps quantity with accessible labels", async () => {
    vi.spyOn(cartApi, "get").mockResolvedValue(cart);
    const update = vi.spyOn(cartApi, "update").mockResolvedValue(cart);
    renderCart();
    await screen.findByText("Fade");
    fireEvent.click(screen.getByRole("button", { name: "Increase quantity for Fade" }));
    expect(update).toHaveBeenCalledWith("l1", 3);
    // The in-flight guard disables controls until the server answers.
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Decrease quantity for Fade" }));
    expect(update).toHaveBeenCalledWith("l1", 1);
  });

  it("removes lines with an identifying label", async () => {
    vi.spyOn(cartApi, "get").mockResolvedValue(cart);
    const remove = vi.spyOn(cartApi, "remove").mockResolvedValue(cart);
    renderCart();
    await screen.findByText("Fade");
    fireEvent.click(screen.getByRole("button", { name: "Remove Fade from cart" }));
    expect(remove).toHaveBeenCalledWith("l1");
  });

  it("clears only after confirmation", async () => {
    vi.spyOn(cartApi, "get").mockResolvedValue(cart);
    const clear = vi.spyOn(cartApi, "clear").mockResolvedValue({ ...cart, groups: [], lineCount: 0 });
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderCart();
    await screen.findByText("Fade");
    fireEvent.click(screen.getByRole("button", { name: "Clear cart" }));
    expect(clear).not.toHaveBeenCalled();
  });

  it("never implies checkout, order, or payment", async () => {
    vi.spyOn(cartApi, "get").mockResolvedValue(cart);
    renderCart();
    await screen.findByText("Fade");
    expect(screen.queryByText(/Buy now/i)).toBeNull();
    expect(screen.queryByText(/Order confirmed/i)).toBeNull();
    expect(screen.queryByText(/Payment successful/i)).toBeNull();
    expect(screen.queryByText(/Purchase complete/i)).toBeNull();
    expect(screen.queryByText(/Paid/i)).toBeNull();
    expect(screen.getByRole("button", { name: "Place order" })).toBeEnabled();
    expect(screen.getByText(/payment will be added in a later stage/i)).toBeInTheDocument();
    expect(screen.getByText(/nothing is reserved or charged/i)).toBeInTheDocument();
  });

  it("shows an empty state with a path back", async () => {
    vi.spyOn(cartApi, "get").mockResolvedValue({ id: null, itemCount: 0, lineCount: 0, subtotal: 0, groups: [] });
    const onBrowse = vi.fn();
    renderCart({ onBrowse });
    expect(await screen.findByText("Your cart is empty.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Continue browsing/ }));
    expect(onBrowse).toHaveBeenCalledTimes(1);
  });

  it("chats with a group's owner without leaking internals", async () => {
    vi.spyOn(cartApi, "get").mockResolvedValue(cart);
    const onChat = vi.fn();
    renderCart({ onChat });
    await screen.findByText("Fade");
    fireEvent.click(screen.getByRole("button", { name: "Chat with Ada Salon about these items" }));
    expect(onChat).toHaveBeenCalledWith({ id: "u-a", username: "ada", avatar: null });
  });
});

describe("CatalogItemDetail add to cart", () => {
  const business: any = {
    userId: "u-a",
    businessName: "Ada Salon",
    username: "ada",
    avatar: null,
    isVerified: false,
  };
  const item: any = {
    id: "i1",
    kind: "SERVICE",
    name: "Fade",
    description: null,
    price: 25,
    currency: "USD",
    imageUrl: null,
    category: null,
  };

  it("adds with feedback and reports failure honestly", async () => {
    const add = vi.spyOn(cartApi, "add").mockResolvedValue({} as any);
    render(
      <CatalogItemDetail
        business={business}
        item={item}
        onBack={() => {}}
        onChatWithItem={() => {}}
        onChat={() => {}}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(add).toHaveBeenCalledWith("i1", 1);
    expect(await screen.findByRole("button", { name: "Added to cart" })).toBeInTheDocument();
  });

  it("surfaces add failures without fake success", async () => {
    vi.spyOn(cartApi, "add").mockRejectedValue(new Error("offline"));
    render(
      <CatalogItemDetail
        business={business}
        item={item}
        onBack={() => {}}
        onChatWithItem={() => {}}
        onChat={() => {}}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
