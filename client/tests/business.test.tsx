import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import BusinessProfileView from "../components/BusinessProfileView";
import BusinessDiscovery from "../components/BusinessDiscovery";
import { launchApi } from "../lib/api";

vi.mock("../context/DeviceContext", () => ({
  useDeviceContext: () => ({ isMobile: false }),
}));

const business = {
  userId: "owner-1",
  businessName: "Ada Salon",
  category: "Beauty",
  description: "Cuts and color.",
  hours: "9–5",
  address: "Main St",
  website: "ada.example",
  username: "ada",
  avatar: null,
  isVerified: true,
  updatedAt: "2026-01-01",
};

describe("BusinessProfileView", () => {
  it("renders persisted fields and chats with the owner", () => {
    const onChat = vi.fn();
    render(<BusinessProfileView business={business} onChat={onChat} onBack={() => {}} />);
    // Name appears in the modal chrome and the profile identity alike.
    expect(screen.getAllByText("Ada Salon").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Cuts and color.")).toBeInTheDocument();
    expect(screen.getByText("Main St")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Chat with Ada Salon/ }));
    expect(onChat).toHaveBeenCalledWith({ id: "owner-1", username: "ada", avatar: null });
  });

  it("omits absent fields and shows no verification without backend state", () => {
    const onChat = vi.fn();
    const { container } = render(
      <BusinessProfileView
        business={{ ...business, description: null, hours: null, address: null, website: null, isVerified: false }}
        onChat={onChat}
        onBack={() => {}}
      />
    );
    expect(screen.queryByText("Cuts and color.")).toBeNull();
    expect(container.querySelector('[title="Verified"]')).toBeNull();
    // Only real action exists: chat (+ modal close).
    expect(screen.getByRole("button", { name: /Chat with/ })).toBeInTheDocument();
  });
});

describe("BusinessDiscovery", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("searches and opens a profile that leads to chat", async () => {
    vi.spyOn(launchApi, "getBusinessCategories").mockResolvedValue([]);
    vi.spyOn(launchApi, "searchBusinesses").mockResolvedValue([business]);
    const onChat = vi.fn();
    render(<BusinessDiscovery onClose={() => {}} onChat={onChat} />);
    fireEvent.change(screen.getByLabelText("Search businesses"), { target: { value: "salon" } });
    expect(await screen.findByRole("button", { name: /Open Ada Salon/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Open Ada Salon/ }));
    expect(screen.getByRole("button", { name: /Chat with Ada Salon/ })).toBeInTheDocument();
  });

  it("shows an honest empty state with no fabricated results", async () => {
    vi.spyOn(launchApi, "getBusinessCategories").mockResolvedValue([]);
    vi.spyOn(launchApi, "searchBusinesses").mockResolvedValue([]);
    render(<BusinessDiscovery onClose={() => {}} onChat={() => {}} />);
    fireEvent.change(screen.getByLabelText("Search businesses"), { target: { value: "zzz-nope" } });
    expect(await screen.findByText("No businesses found")).toBeInTheDocument();
  });
});
