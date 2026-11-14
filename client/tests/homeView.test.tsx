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

  it("shows the smart display and real status updates without fabricating data", () => {
    render(
      <HomeView
        user={{ id: "me", username: "Ada", avatar: null } as any}
        chats={[
          {
            id: "c1",
            name: null,
            createdAt: new Date().toISOString(),
            unreadCount: 2,
            members: [
              { id: "me", username: "Ada", avatar: null },
              { id: "other", username: "Grace", avatar: null },
            ],
            lastMessage: { text: "See you soon", createdAt: new Date().toISOString() },
          } as any,
        ]}
        statusGroups={[
          {
            userId: "other",
            user: { id: "other", username: "Grace", avatar: null },
            statuses: [{ id: "s1" } as any],
            allViewed: false,
          },
        ]}
        recentCalls={[{ status: "missed", calleeId: "me" } as any]}
        onSelectChat={vi.fn()}
        onNewChat={vi.fn()}
        onOpenAssistant={vi.fn()}
        onOpenCalls={vi.fn()}
        onOpenSaved={vi.fn()}
        onOpenChannels={vi.fn()}
        onOpenUpdates={vi.fn()}
      />
    );

    expect(screen.getByRole("region", { name: "Smart display" })).toBeInTheDocument();
    expect(screen.getByText("1 new status update")).toBeInTheDocument();
    expect(screen.getByText(/2 new messages/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View Grace's status" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open conversation with Grace" })).toBeInTheDocument();
    expect(screen.getByText("Missed")).toBeInTheDocument();
  });
});
