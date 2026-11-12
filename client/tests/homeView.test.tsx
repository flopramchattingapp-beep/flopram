import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import HomeView from "../components/HomeView";

describe("HomeView", () => {
  it("shows working navigation to channels and updates instead of planned placeholders", () => {
    const onOpenChannels = vi.fn();
    const onOpenUpdates = vi.fn();
    render(
      <HomeView
        user={null}
        chats={[]}
        onSelectChat={vi.fn()}
        onNewChat={vi.fn()}
        onOpenAssistant={vi.fn()}
        onOpenCalls={vi.fn()}
        onOpenSaved={vi.fn()}
        onOpenChannels={onOpenChannels}
        onOpenUpdates={onOpenUpdates}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Open channels" }));
    fireEvent.click(screen.getByRole("button", { name: "Open updates" }));

    expect(onOpenChannels).toHaveBeenCalledOnce();
    expect(onOpenUpdates).toHaveBeenCalledOnce();
    expect(screen.queryByText("On the horizon")).not.toBeInTheDocument();
    expect(screen.queryByText("Planned")).not.toBeInTheDocument();
  });
});
