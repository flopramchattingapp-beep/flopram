import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import FeatureShowcase from "../components/landing/FeatureShowcase";

describe("FeatureShowcase", () => {
  it("explores implemented product areas without losing the selected tab", () => {
    render(<FeatureShowcase />);

    expect(screen.getByRole("tab", { name: /Chats/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Private one-to-one and group chats");

    fireEvent.click(screen.getByRole("tab", { name: /AI Assistant/ }));

    expect(screen.getByRole("tab", { name: /AI Assistant/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("summarize a conversation");
    expect(screen.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", "story-tab-ai");
  });

  it("makes every requested product area available in the feature selector", () => {
    render(<FeatureShowcase />);

    for (const label of [
      "Chats",
      "Spaces",
      "Status Updates",
      "Communities",
      "Ghost Mode",
      "AI Assistant",
      "Calls",
      "Channels",
    ]) {
      expect(screen.getByRole("tab", { name: label })).toBeInTheDocument();
    }
  });

  it("supports arrow-key navigation between feature previews", () => {
    render(<FeatureShowcase />);

    const chatsTab = screen.getByRole("tab", { name: "Chats" });
    chatsTab.focus();
    fireEvent.keyDown(chatsTab, { key: "ArrowRight" });

    expect(screen.getByRole("tab", { name: "Spaces" })).toHaveFocus();
    expect(screen.getByRole("tabpanel")).toHaveTextContent("one Spaces view");
  });
});
