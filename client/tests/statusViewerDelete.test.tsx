import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StatusGroup } from "../lib/types";

const { removeStatus, removeGroupStatus, viewStatus, viewsStatus, likeStatus } = vi.hoisted(() => ({
  removeStatus: vi.fn(),
  removeGroupStatus: vi.fn(),
  viewStatus: vi.fn(),
  viewsStatus: vi.fn(),
  likeStatus: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  statusApi: {
    remove: removeStatus,
    view: viewStatus,
    views: viewsStatus,
    like: likeStatus,
  },
  groupStatusApi: {
    remove: removeGroupStatus,
  },
}));

import StatusViewer from "../components/StatusViewer";

function group(status: Record<string, any>): StatusGroup[] {
  return [
    {
      userId: "me",
      user: { id: "me", username: "Me", avatar: null },
      statuses: [
        {
          id: "s1",
          text: "Hello",
          mediaUrl: null,
          mediaType: null,
          backgroundColor: "#16a34a",
          userId: "me",
          createdAt: new Date().toISOString(),
          _count: { views: 0, likes: 0 },
          ...status,
        } as any,
      ],
      allViewed: false,
    },
  ];
}

describe("StatusViewer deletion", () => {
  beforeEach(() => {
    removeStatus.mockReset().mockResolvedValue({ ok: true });
    removeGroupStatus.mockReset().mockResolvedValue({ ok: true });
    viewStatus.mockReset().mockResolvedValue({ ok: true });
    viewsStatus.mockReset().mockResolvedValue([]);
    likeStatus.mockReset().mockResolvedValue({ liked: true, count: 1 });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    removeStatus.mockClear();
    removeGroupStatus.mockClear();
  });

  it("deletes a personal status through the personal endpoint", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const onClose = vi.fn();
    render(
      <StatusViewer
        groups={group({})}
        currentUserId="me"
        onClose={onClose}
        onViewed={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Delete status" }));

    await waitFor(() => expect(removeStatus).toHaveBeenCalledWith("s1"));
    expect(removeGroupStatus).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("deletes a group status through the group endpoint (tagged _groupChatId)", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const onClose = vi.fn();
    render(
      <StatusViewer
        groups={group({ _groupChatId: "chat-1" })}
        currentUserId="me"
        onClose={onClose}
        onViewed={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Delete status" }));

    await waitFor(() => expect(removeGroupStatus).toHaveBeenCalledWith("s1"));
    expect(removeStatus).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});
