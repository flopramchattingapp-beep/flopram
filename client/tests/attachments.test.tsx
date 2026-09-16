import { describe, it, expect, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import {
  ATTACHMENT_ITEMS,
  ATTACHMENT_KINDS,
  getAttachmentItems,
} from "../components/attachments";
import AttachmentMenu from "../components/AttachmentMenu";
import AttachSheet from "../components/mobile/AttachSheet";

const EXPECTED_ORDER = [
  "photo",
  "video",
  "file",
  "location",
  "contact",
  "poll",
  "payment",
  "viewonce",
  "schedule",
] as const;

describe("attachment contract", () => {
  it("exposes all nine actions in canonical order", () => {
    expect([...ATTACHMENT_KINDS]).toEqual([...EXPECTED_ORDER]);
    expect(ATTACHMENT_ITEMS).toHaveLength(9);
  });

  it("resolves view-once label and active flag from shared state", () => {
    const off = getAttachmentItems(false);
    const on = getAttachmentItems(true);

    expect(off.find((i) => i.kind === "viewonce")?.label).toBe("View-once");
    expect(off.find((i) => i.kind === "viewonce")?.active).toBeFalsy();
    expect(on.find((i) => i.kind === "viewonce")?.label).toBe("View-once on");
    expect(on.find((i) => i.kind === "viewonce")?.active).toBe(true);

    // No other action ever becomes active.
    expect(off.filter((i) => i.active)).toHaveLength(0);
    expect(on.filter((i) => i.active).map((i) => i.kind)).toEqual(["viewonce"]);
  });
});

describe("view-once presentation", () => {
  it("desktop menu shows inactive vs active view-once state", () => {
    const onSelect = vi.fn();
    const { unmount } = render(
      <AttachmentMenu viewOnceActive={false} onSelect={onSelect} />
    );
    expect(screen.getByRole("menuitem", { name: "View-once" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "View-once on" })).toBeNull();
    unmount();
    cleanup();

    render(<AttachmentMenu viewOnceActive onSelect={onSelect} />);
    expect(screen.getByRole("menuitem", { name: "View-once on" })).toBeInTheDocument();
  });

  it("mobile sheet shows inactive vs active view-once state", () => {
    const onPick = vi.fn();
    const onClose = vi.fn();
    const { unmount } = render(
      <AttachSheet viewOnce={false} onPick={onPick} onClose={onClose} />
    );
    expect(screen.getByRole("dialog", { name: "Attachments" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View-once" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "View-once on" })).toBeNull();
    unmount();
    cleanup();

    render(<AttachSheet viewOnce onPick={onPick} onClose={onClose} />);
    expect(screen.getByRole("button", { name: "View-once on" })).toBeInTheDocument();
  });
});
