import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Channel } from "../lib/types";

const { list, my, myPersonal, follow, unfollow, create } = vi.hoisted(() => ({
  list: vi.fn(),
  my: vi.fn(),
  myPersonal: vi.fn(),
  follow: vi.fn(),
  unfollow: vi.fn(),
  create: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  channelApi: {
    list,
    my,
    myPersonal,
    follow,
    unfollow,
    create,
  },
  requestErrorMessage: (_err: unknown, fallback: string) => fallback,
}));

// The panel reads the signed-in user to keep the channels dock badge in
// sync (lib/badges.ts). A signed-in stub keeps that path exercised.
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "u1", username: "tester" }, token: "t" }),
}));

import ChannelsPanel from "../components/ChannelsPanel";

function channel(overrides: Partial<Channel> = {}): Channel {
  return {
    id: "c1",
    name: "Design Weekly",
    description: null,
    avatar: null,
    creatorId: "other",
    isPersonal: false,
    createdAt: new Date().toISOString(),
    _count: { followers: 3, messages: 5 },
    isFollowing: false,
    ...overrides,
  } as Channel;
}

describe("ChannelsPanel", () => {
  beforeEach(() => {
    list.mockReset().mockResolvedValue({ channels: [channel()], total: 1, page: 1, pages: 1 });
    my.mockReset().mockResolvedValue([]);
    myPersonal.mockReset().mockResolvedValue(null);
    follow.mockReset().mockResolvedValue({ ok: true });
    unfollow.mockReset().mockResolvedValue({ ok: true });
    create.mockReset();
  });

  it("opens a channel from the directory row", async () => {
    const onSelectChannel = vi.fn();
    render(<ChannelsPanel users={[]} onSelectChannel={onSelectChannel} />);

    fireEvent.click(screen.getByRole("button", { name: "Discover" }));
    const row = await screen.findByRole("button", { name: "Open Design Weekly" });
    fireEvent.click(row);

    expect(onSelectChannel).toHaveBeenCalledWith(expect.objectContaining({ id: "c1" }));
  });

  it("adds a followed channel to Your channels immediately", async () => {
    render(<ChannelsPanel users={[]} onSelectChannel={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Discover" }));
    fireEvent.click(await screen.findByRole("button", { name: "Follow Design Weekly" }));

    await waitFor(() => expect(follow).toHaveBeenCalledWith("c1"));
    fireEvent.click(screen.getByRole("button", { name: "Following" }));
    expect(await screen.findByRole("button", { name: "Open Design Weekly" })).toBeInTheDocument();
    expect(screen.queryByText("No channels yet")).not.toBeInTheDocument();
  });
});
