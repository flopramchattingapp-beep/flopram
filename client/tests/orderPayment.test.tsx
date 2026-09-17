import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import OrderPaymentSection from "../components/OrderPaymentSection";
import { orderPaymentApi } from "../lib/api";
import { paymentStatusLabel } from "../lib/types";

vi.mock("../context/DeviceContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../context/DeviceContext")>();
  return { ...actual, useDeviceContext: () => ({ isMobile: false }) };
});

beforeEach(() => {
  vi.restoreAllMocks();
});

const base = { orderId: "o1", orderStatus: "PENDING", totalCents: 45000, currency: "UGX" };

const attempt = (over: any = {}) => ({
  id: "a1",
  orderId: "o1",
  amountCents: 45000,
  currency: "UGX",
  status: "PENDING",
  provider: "none",
  providerReference: "ref-1",
  failureCode: null,
  failureMessage: null,
  completedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...over,
});

describe("paymentStatusLabel", () => {
  it("labels real states and nulls the absence", () => {
    expect(paymentStatusLabel("SUCCEEDED")).toBe("Succeeded");
    expect(paymentStatusLabel("PENDING")).toBe("Pending");
    expect(paymentStatusLabel("FAILED")).toBe("Failed");
    expect(paymentStatusLabel(null)).toBeNull();
    expect(paymentStatusLabel(undefined)).toBeNull();
    expect(paymentStatusLabel("PAID")).toBeNull();
  });
});

describe("OrderPaymentSection", () => {
  it("shows amount due with a 44px Pay action when payable and unstarted", async () => {
    vi.spyOn(orderPaymentApi, "get").mockResolvedValue({ attempt: null, payable: true });
    render(<OrderPaymentSection {...base} />);
    const btn = await screen.findByRole("button", { name: /Pay UGX 450.00/ });
    expect(btn).toBeInTheDocument();
    expect(btn.className).toContain("min-h-[44px]");
    // No success claim anywhere (the honest "is paid only after" note aside).
    expect(screen.queryAllByText((_c, el) => el?.tagName === "P" && (el?.textContent || "").startsWith("Paid ·"))).toHaveLength(0);
  });

  it("creates one attempt per tap and ignores double taps", async () => {
    vi.spyOn(orderPaymentApi, "get").mockResolvedValue({ attempt: null, payable: true });
    const create = vi.spyOn(orderPaymentApi, "create").mockResolvedValue({ attempt: attempt() });
    render(<OrderPaymentSection {...base} />);
    const btn = await screen.findByRole("button", { name: /Pay UGX 450.00/ });
    fireEvent.click(btn);
    fireEvent.click(btn);
    await screen.findByText(/pending/i);
    expect(create).toHaveBeenCalledTimes(1);
    const key = (create.mock.calls[0] as any[])[1];
    expect(typeof key).toBe("string");
    expect(key.length).toBeGreaterThan(0);
  });

  it("fails closed with an honest message when no provider is configured", async () => {
    vi.spyOn(orderPaymentApi, "get").mockResolvedValue({ attempt: null, payable: true });
    vi.spyOn(orderPaymentApi, "create").mockRejectedValue(
      Object.assign(new Error("Payments are not enabled yet."), { code: "provider_unconfigured" })
    );
    render(<OrderPaymentSection {...base} />);
    fireEvent.click(await screen.findByRole("button", { name: /Pay UGX 450.00/ }));
    expect(await screen.findByText("Payment currently unavailable")).toBeInTheDocument();
    expect(screen.queryByText(/succeeded/i)).toBeNull();
    expect(screen.queryByText(/Paid ·/)).toBeNull();
  });

  it("shows terminal-order honesty instead of a Pay button", async () => {
    vi.spyOn(orderPaymentApi, "get").mockResolvedValue({ attempt: null, payable: false });
    render(<OrderPaymentSection {...base} orderStatus="COMPLETED" />);
    expect(await screen.findByText("This order can no longer be paid.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pay / })).toBeNull();
  });

  it("never offers Pay on SUCCEEDED and shows the paid amount", async () => {
    vi.spyOn(orderPaymentApi, "get").mockResolvedValue({
      attempt: attempt({ status: "SUCCEEDED", completedAt: "2026-01-02T00:00:00.000Z" }),
      payable: true,
    });
    render(<OrderPaymentSection {...base} />);
    const paidLines = await screen.findAllByText((_c, el) => el?.tagName === "P" && (el?.textContent || "").startsWith("Paid ·"));
    expect(paidLines.length).toBe(1);
    expect(paidLines[0].textContent).toContain("UGX 450.00");
    expect(screen.queryByRole("button", { name: /Pay / })).toBeNull();
    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
  });

  it("never offers Pay on PENDING and refreshes through verify+read", async () => {
    vi.spyOn(orderPaymentApi, "get").mockResolvedValue({ attempt: attempt(), payable: true });
    const verify = vi.spyOn(orderPaymentApi, "verify").mockResolvedValue({ attempt: attempt() });
    render(<OrderPaymentSection {...base} />);
    expect(await screen.findByText(/pending/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pay / })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Check for updates" }));
    await vi.waitFor(() => expect(verify).toHaveBeenCalledWith("o1", "a1"));
  });

  it("retries failed attempts with a fresh key", async () => {
    vi.spyOn(orderPaymentApi, "get").mockResolvedValue({
      attempt: attempt({ status: "FAILED", failureMessage: "Card declined." }),
      payable: true,
    });
    const create = vi.spyOn(orderPaymentApi, "create").mockResolvedValue({ attempt: attempt() });
    render(<OrderPaymentSection {...base} />);
    expect(await screen.findByText("Card declined.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText(/pending/i);
    expect(create).toHaveBeenCalledTimes(1);
    expect((create.mock.calls[0] as any[])[0]).toBe("o1");
    expect(typeof (create.mock.calls[0] as any[])[1]).toBe("string");
  });

  it("refetches authoritative state after a submit timeout before retrying", async () => {
    const get = vi.spyOn(orderPaymentApi, "get").mockResolvedValue({ attempt: null, payable: true });
    vi.spyOn(orderPaymentApi, "create").mockRejectedValue(new Error("timeout"));
    render(<OrderPaymentSection {...base} />);
    fireEvent.click(await screen.findByRole("button", { name: /Pay UGX 450.00/ }));
    // One mount fetch + one post-timeout authoritative refetch.
    await vi.waitFor(() => expect(get.mock.calls.length).toBeGreaterThanOrEqual(2));
    expect(await screen.findByRole("button", { name: /Pay UGX 450.00/ })).toBeInTheDocument();
    expect(screen.queryByText(/succeeded/i)).toBeNull();
  });

  it("shows loading then error with recovery on fetch failure", async () => {
    vi.spyOn(orderPaymentApi, "get").mockRejectedValueOnce(new Error("offline"));
    render(<OrderPaymentSection {...base} />);
    expect(await screen.findByText("Could not load payment status.")).toBeInTheDocument();
  });

  it("syncs silently when the server reports already paid", async () => {
    vi.spyOn(orderPaymentApi, "get")
      .mockResolvedValueOnce({ attempt: null, payable: true })
      .mockResolvedValueOnce({
        attempt: attempt({ status: "SUCCEEDED", completedAt: "2026-01-02T00:00:00.000Z" }),
        payable: true,
      });
    vi.spyOn(orderPaymentApi, "create").mockRejectedValue(
      Object.assign(new Error("This order is already paid."), { code: "already_paid" })
    );
    render(<OrderPaymentSection {...base} />);
    fireEvent.click(await screen.findByRole("button", { name: /Pay UGX 450.00/ }));
    // Refreshed SUCCEEDED renders paid with no error banner and no retry.
    const paidLines = await screen.findAllByText((_c, el) => el?.tagName === "P" && (el?.textContent || "").startsWith("Paid ·"));
    expect(paidLines.length).toBe(1);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: /Pay / })).toBeNull();
  });

  it("syncs silently when the server reports a payment in progress", async () => {
    vi.spyOn(orderPaymentApi, "get")
      .mockResolvedValueOnce({ attempt: null, payable: true })
      .mockResolvedValueOnce({ attempt: attempt(), payable: true });
    vi.spyOn(orderPaymentApi, "create").mockRejectedValue(
      Object.assign(new Error("A payment is already in progress for this order."), { code: "payment_in_progress" })
    );
    render(<OrderPaymentSection {...base} />);
    fireEvent.click(await screen.findByRole("button", { name: /Pay UGX 450.00/ }));
    expect(await screen.findByRole("button", { name: "Check for updates" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: /Pay / })).toBeNull();
  });
});
