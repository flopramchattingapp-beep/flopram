import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import BusinessProfileView from "../components/BusinessProfileView";
import BusinessDiscovery from "../components/BusinessDiscovery";
import BusinessSetup from "../components/BusinessSetup";
import { ToastProvider } from "../components/ToastProvider";
import { launchApi } from "../lib/api";

vi.mock("../context/DeviceContext", () => ({
  useDeviceContext: () => ({ isMobile: false }),
}));

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "owner-1", username: "ada", avatar: null, isVerified: false } }),
}));

beforeEach(() => {
  vi.restoreAllMocks();
});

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

describe("BusinessProfileView owner states", () => {
  it("shows Manage only to the owner, never a chat-with-self", () => {
    const onManage = vi.fn();
    const onChat = vi.fn();
    render(
      <BusinessProfileView
        business={business}
        onChat={onChat}
        onBack={() => {}}
        isOwner
        onManage={onManage}
      />
    );
    const manage = screen.getByRole("button", { name: "Manage this business" });
    expect(manage).toBeInTheDocument();
    fireEvent.click(manage);
    expect(onManage).toHaveBeenCalledTimes(1);
  });

  it("shows no Manage action to ordinary visitors", () => {
    render(<BusinessProfileView business={business} onChat={() => {}} onBack={() => {}} />);
    expect(screen.queryByRole("button", { name: "Manage this business" })).toBeNull();
    expect(screen.getByRole("button", { name: /Chat with/ })).toBeInTheDocument();
  });

  it("preview mode hides Chat and says what it is", () => {
    render(<BusinessProfileView business={business} onBack={() => {}} />);
    expect(screen.queryByRole("button", { name: /Chat with/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Manage this business" })).toBeNull();
    expect(screen.getByText(/Preview — this is how customers see your business/)).toBeInTheDocument();
  });
});

describe("BusinessDiscovery owner", () => {
  it("offers Manage on your own business", async () => {
    vi.spyOn(launchApi, "getBusinessCategories").mockResolvedValue([]);
    vi.spyOn(launchApi, "searchBusinesses").mockResolvedValue([business]);
    const onManage = vi.fn();
    render(<BusinessDiscovery onClose={() => {}} onChat={() => {}} viewerId="owner-1" onManage={onManage} />);
    fireEvent.change(screen.getByLabelText("Search businesses"), { target: { value: "salon" } });
    fireEvent.click(await screen.findByRole("button", { name: /Open Ada Salon/ }));
    fireEvent.click(screen.getByRole("button", { name: "Manage this business" }));
    expect(onManage).toHaveBeenCalledTimes(1);
  });
});

describe("BusinessSetup management form", () => {
  const setupApi = (profile: any = { businessName: "Ada Salon", category: "Beauty" }) => {
    vi.spyOn(launchApi, "getBusinessProfile").mockResolvedValue(profile);
    vi.spyOn(launchApi, "getSubscription").mockResolvedValue({ tier: "free" } as any);
  };
  const renderForm = () =>
    render(
      <ToastProvider>
        <BusinessSetup />
      </ToastProvider>
    );

  it("populates existing values with accessible labels", async () => {
    setupApi();
    renderForm();
    const name = await screen.findByLabelText(/Business Name/);
    expect((name as HTMLInputElement).value).toBe("Ada Salon");
    expect((screen.getByLabelText("Category") as HTMLInputElement).value).toBe("Beauty");
  });

  it("blocks save with an inline error when the name is empty", async () => {
    setupApi({ businessName: "" });
    const setSpy = vi.spyOn(launchApi, "setBusinessProfile").mockResolvedValue({} as any);
    renderForm();
    await screen.findByLabelText(/Business Name/);
    fireEvent.click(screen.getByRole("button", { name: "Save Business Profile" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(setSpy).not.toHaveBeenCalled();
  });

  it("disables while saving and confirms success", async () => {
    setupApi();
    let resolve!: (v: any) => void;
    vi.spyOn(launchApi, "setBusinessProfile").mockImplementation(
      () => new Promise((r) => { resolve = r; })
    );
    renderForm();
    await screen.findByLabelText(/Business Name/);
    fireEvent.click(screen.getByRole("button", { name: "Save Business Profile" }));
    expect(screen.getByRole("button", { name: "Saving..." })).toBeDisabled();
    resolve({ ok: true });
    expect(await screen.findByText("Business profile updated")).toBeInTheDocument();
  });

  it("keeps values and reports network failure", async () => {
    setupApi();
    vi.spyOn(launchApi, "setBusinessProfile").mockRejectedValue(new Error("offline"));
    renderForm();
    await screen.findByLabelText(/Business Name/);
    fireEvent.click(screen.getByRole("button", { name: "Save Business Profile" }));
    // The failure surfaces (toast) while the form keeps its values.
    expect(await screen.findByText("offline")).toBeInTheDocument();
    expect((screen.getByLabelText(/Business Name/) as HTMLInputElement).value).toBe("Ada Salon");
  });

  it("preview is gated on a name and shows the public view", async () => {
    setupApi({ businessName: "" });
    renderForm();
    await screen.findByLabelText(/Business Name/);
    expect(screen.getByRole("button", { name: "Preview public profile" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Business Name/), { target: { value: "Ada Salon" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview public profile" }));
    expect(await screen.findByText(/Preview — this is how customers see your business/)).toBeInTheDocument();
  });
});
