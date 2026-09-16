import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import CatalogView from "../components/CatalogView";
import CatalogItemDetail from "../components/CatalogItemDetail";
import CatalogManager from "../components/CatalogManager";
import BusinessProfileView from "../components/BusinessProfileView";
import { ToastProvider } from "../components/ToastProvider";
import { launchApi } from "../lib/api";
import { formatCatalogPrice } from "../lib/types";
import type { CatalogBundle } from "../lib/types";

vi.mock("../context/DeviceContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../context/DeviceContext")>();
  return { ...actual, useDeviceContext: () => ({ isMobile: false }) };
});

beforeEach(() => {
  vi.restoreAllMocks();
});

const business: any = {
  userId: "owner-b",
  businessName: "Ada Salon",
  category: "Beauty",
  description: "Cuts and color.",
  hours: null,
  address: null,
  website: null,
  username: "ada",
  avatar: null,
  isVerified: false,
  updatedAt: null,
};

const items: any[] = [
  {
    id: "i1",
    kind: "SERVICE",
    name: "Fade",
    description: "Clean fade.",
    price: 25,
    currency: "USD",
    imageUrl: null,
    category: { id: "c1", name: "Hair" },
    updatedAt: null,
  },
  {
    id: "i2",
    kind: "PRODUCT",
    name: "Pomade",
    description: null,
    price: null,
    currency: null,
    imageUrl: null,
    category: null,
    updatedAt: null,
  },
];

const bundle: CatalogBundle = {
  business,
  categories: [{ id: "c1", name: "Hair", description: null }],
  items,
};

describe("formatCatalogPrice", () => {
  it("formats price lines honestly without implying purchase", () => {
    expect(formatCatalogPrice({ price: 25, currency: "USD" })).toBe("USD 25.00");
    expect(formatCatalogPrice({ price: null, currency: null })).toBeNull();
    expect(formatCatalogPrice({ price: NaN, currency: "USD" })).toBeNull();
  });
});

describe("CatalogView", () => {
  it("lists offerings with kind, price and honest fallback", () => {
    const onSelectItem = vi.fn();
    render(<CatalogView bundle={bundle} onBack={() => {}} onSelectItem={onSelectItem} />);
    expect(screen.getByText("Fade")).toBeInTheDocument();
    expect(screen.getByText("USD 25.00")).toBeInTheDocument();
    expect(screen.getByText("Price on request")).toBeInTheDocument();
    expect(screen.getByText("Service")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "View Fade" }));
    expect(onSelectItem).toHaveBeenCalledWith(items[0]);
  });

  it("filters by category", () => {
    render(<CatalogView bundle={bundle} onBack={() => {}} onSelectItem={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Hair" }));
    expect(screen.getByText("Fade")).toBeInTheDocument();
    expect(screen.queryByText("Pomade")).toBeNull();
  });

  it("shows an intentional empty state, never fake products", () => {
    render(
      <CatalogView
        bundle={{ ...bundle, items: [], categories: [] }}
        onBack={() => {}}
        onSelectItem={() => {}}
      />
    );
    expect(screen.getByText("No products or services listed yet.")).toBeInTheDocument();
  });
});

describe("CatalogItemDetail", () => {
  it("starts a chat with an editable inquiry draft, never an order", () => {
    const onChatWithItem = vi.fn();
    render(
      <CatalogItemDetail
        business={business}
        item={items[0]}
        onBack={() => {}}
        onChatWithItem={onChatWithItem}
        onChat={() => {}}
      />
    );
    expect(screen.getByText("Clean fade.")).toBeInTheDocument();
    expect(screen.queryByText(/Buy now/i)).toBeNull();
    expect(screen.queryByText(/Order confirmed/i)).toBeNull();
    expect(screen.queryByText(/Payment successful/i)).toBeNull();
    expect(screen.queryByText(/checkout/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Chat about this service/ }));
    expect(onChatWithItem).toHaveBeenCalledWith("Fade");
  });
});

describe("BusinessProfileView catalog integration", () => {
  it("previews offerings and opens the full catalog", async () => {
    vi.spyOn(launchApi, "getCatalog").mockResolvedValue(bundle);
    render(<BusinessProfileView business={business} onChat={() => {}} onBack={() => {}} />);
    expect(await screen.findByText("Catalog · 2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "View full catalog" }));
    expect(screen.getByText("Pomade")).toBeInTheDocument();
  });

  it("hides the catalog section when there is nothing published", async () => {
    vi.spyOn(launchApi, "getCatalog").mockResolvedValue({ ...bundle, items: [] });
    render(<BusinessProfileView business={business} onChat={() => {}} onBack={() => {}} />);
    await screen.findByText("Cuts and color.");
    expect(screen.queryByText(/Catalog ·/)).toBeNull();
  });
});

describe("CatalogManager", () => {
  const setupApi = () => {
    vi.spyOn(launchApi, "listCatalogCategories").mockResolvedValue([
      { id: "c1", name: "Hair", description: null },
    ]);
    vi.spyOn(launchApi, "listCatalogItems").mockResolvedValue(items);
  };
  const renderManager = () =>
    render(
      <ToastProvider>
        <CatalogManager />
      </ToastProvider>
    );

  it("lists categories and draft/published items", async () => {
    setupApi();
    renderManager();
    expect(await screen.findByText("Hair")).toBeInTheDocument();
    expect(screen.getByText("Fade")).toBeInTheDocument();
    expect(screen.getByText(/USD 25\.00 · Draft/)).toBeInTheDocument();
    expect(screen.getByText(/Price on request · Draft/)).toBeInTheDocument();
  });

  it("creates a category and refreshes", async () => {
    setupApi();
    const create = vi.spyOn(launchApi, "createCatalogCategory").mockResolvedValue({ id: "c2" });
    renderManager();
    await screen.findByText("Hair");
    fireEvent.change(screen.getByLabelText("New category name"), { target: { value: "Nails" } });
    fireEvent.click(screen.getByRole("button", { name: "Add category" }));
    expect(create).toHaveBeenCalledWith({ name: "Nails" });
  });

  it("validates items before saving", async () => {
    setupApi();
    const create = vi.spyOn(launchApi, "createCatalogItem").mockResolvedValue({ id: "i3" });
    renderManager();
    await screen.findByText("Hair");
    fireEvent.click(screen.getByRole("button", { name: /Add item/ }));
    fireEvent.click(screen.getByRole("button", { name: "Create item" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it("toggles publish state explicitly", async () => {
    setupApi();
    const update = vi.spyOn(launchApi, "updateCatalogItem").mockResolvedValue({ id: "i1" });
    renderManager();
    await screen.findByText("Fade");
    fireEvent.click(screen.getByRole("button", { name: "Publish Fade" }));
    expect(update).toHaveBeenCalledWith(
      "i1",
      expect.objectContaining({ name: "Fade", isPublished: true })
    );
  });

  it("confirms before deleting an item", async () => {
    setupApi();
    const del = vi.spyOn(launchApi, "deleteCatalogItem").mockResolvedValue({ ok: true });
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderManager();
    await screen.findByText("Fade");
    fireEvent.click(screen.getByRole("button", { name: "Delete Fade" }));
    expect(del).not.toHaveBeenCalled();
  });
});
