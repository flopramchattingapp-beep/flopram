import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import BusinessProfileView from "../components/BusinessProfileView";
import BusinessDiscovery from "../components/BusinessDiscovery";
import BusinessSetup from "../components/BusinessSetup";
import ConversationList from "../components/ConversationList";
import MessageInput from "../components/MessageInput";
import { ToastProvider } from "../components/ToastProvider";
import { DeviceProvider } from "../context/DeviceContext";
import { launchApi, businessOrderApi } from "../lib/api";
import {
  businessNameOf,
  BUSINESS_INQUIRIES,
  applyInquiryDraft,
} from "../lib/business";

vi.mock("../context/DeviceContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../context/DeviceContext")>();
  return { ...actual, useDeviceContext: () => ({ isMobile: false }) };
});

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

describe("business conversation display helpers", () => {
  const bizChat: any = {
    id: "c1",
    isGroup: false,
    business: { userId: "owner-b", businessName: "Ada Salon" },
  };

  it("prefers the trusted business name on 1:1 chats only", () => {
    expect(businessNameOf(bizChat)).toBe("Ada Salon");
    expect(businessNameOf({ isGroup: true, business: bizChat.business })).toBeNull();
    expect(businessNameOf({ isGroup: false, business: null })).toBeNull();
    expect(businessNameOf({ isGroup: false })).toBeNull();
    expect(businessNameOf({ isGroup: false, business: { businessName: "  " } } as any)).toBeNull();
  });

  it("ships a fixed set of generic inquiry starters", () => {
    expect(BUSINESS_INQUIRIES).toHaveLength(4);
    for (const inq of BUSINESS_INQUIRIES) {
      expect(inq.label.length).toBeGreaterThan(0);
      expect(inq.draft.endsWith("?")).toBe(true);
    }
  });

  it("inserts drafts without duplicating or destroying text", () => {
    expect(applyInquiryDraft("", "Q?")).toBe("Q?");
    expect(applyInquiryDraft("  ", "Q?")).toBe("Q?");
    expect(applyInquiryDraft("hello", "Q?")).toBe("hello\nQ?");
    expect(applyInquiryDraft("Q?", "Q?")).toBe("Q?");
  });
});

describe("business conversation UI", () => {
  const bizChat: any = {
    id: "c1",
    name: null,
    isGroup: false,
    avatar: null,
    unreadCount: 0,
    lastMessage: null,
    pinnedMessageId: null,
    members: [
      { id: "owner-1", username: "me", avatar: null, online: false },
      { id: "owner-b", username: "ada", avatar: null, online: true },
    ],
    business: { userId: "owner-b", businessName: "Ada Salon", category: "Beauty" },
  };
  const plainChat: any = { ...bizChat, id: "c2", business: null };

  const listProps = (chats: any[]) => ({
    chats,
    users: [],
    activeChat: null,
    onSelectChat: () => {},
    onSelectUser: () => {},
    onNewChat: () => {},
  });

  it("shows the business name and tag on business chats only", () => {
    vi.spyOn(launchApi, "getSaved").mockResolvedValue([]);
    const { unmount } = render(<ConversationList {...listProps([bizChat])} />);
    expect(screen.getByText("Ada Salon")).toBeInTheDocument();
    expect(screen.getByText("Business")).toBeInTheDocument();
    unmount();
    render(<ConversationList {...listProps([plainChat])} />);
    expect(screen.queryByText("Business")).toBeNull();
  });

  it("shows inquiry starters only for business conversations", () => {
    const base = {
      onSendText: () => {},
      onSendFile: () => {},
      onTyping: () => {},
      onStopTyping: () => {},
    };
    const wrap = (ui: JSX.Element) =>
      render(
        <DeviceProvider>
          <ToastProvider>{ui}</ToastProvider>
        </DeviceProvider>
      );
    const { unmount } = wrap(<MessageInput {...base} businessName="Ada Salon" />);
    expect(screen.getByRole("group", { name: "Ask Ada Salon" })).toBeInTheDocument();
    const chip = screen.getByRole("button", { name: "Ask about hours" });
    fireEvent.click(chip);
    expect(screen.getByPlaceholderText("Message…")).toHaveValue("What are your opening hours?");
    unmount();
    wrap(<MessageInput {...base} />);
    expect(screen.queryByRole("button", { name: /Ask about/ })).toBeNull();
  });
});

describe("BusinessSetup management form", () => {
  const setupApi = (profile: any = { businessName: "Ada Salon", category: "Beauty" }) => {
    vi.spyOn(launchApi, "getBusinessProfile").mockResolvedValue(profile);
    vi.spyOn(launchApi, "getSubscription").mockResolvedValue({ tier: "free" } as any);
    vi.spyOn(launchApi, "listCatalogCategories").mockResolvedValue([]);
    vi.spyOn(launchApi, "listCatalogItems").mockResolvedValue([]);
    vi.spyOn(businessOrderApi, "list").mockResolvedValue([]);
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
