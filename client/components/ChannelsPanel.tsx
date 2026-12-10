"use client";

import { useState, useEffect, useRef } from "react";
import { Channel, User } from "@/lib/types";
import { channelApi, requestErrorMessage } from "@/lib/api";
import { resolveMediaUrl } from "@/lib/media";
import { markChannelsSeenFor } from "@/lib/badges";
import { useAuth } from "@/hooks/useAuth";
import { Share2 } from "lucide-react";

interface ChannelsPanelProps {
  users: User[];
  onSelectChannel?: (channel: Channel) => void;
}

type ChannelsTab = "following" | "discover";

function ChannelAvatar({
  channel,
  className = "",
}: {
  channel: Channel;
  className?: string;
}) {
  return (
    <div
      className={`w-11 h-11 rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center text-sm font-bold text-white flex-shrink-0 overflow-hidden ${className}`}
    >
      {channel.avatar ? (
        <img
          src={resolveMediaUrl(channel.avatar)}
          alt=""
          className="w-full h-full object-cover"
        />
      ) : (
        channel.name.charAt(0).toUpperCase()
      )}
    </div>
  );
}

function Followers({ count, messages }: { count?: number; messages?: number }) {
  const parts: string[] = [`${count || 0} follower${count === 1 ? "" : "s"}`];
  if (typeof messages === "number") parts.push(`${messages} post${messages === 1 ? "" : "s"}`);
  return <>{parts.join(" • ")}</>;
}

export default function ChannelsPanel({ users, onSelectChannel }: ChannelsPanelProps) {
  const { user } = useAuth();
  const [channels, setChannels] = useState<Channel[]>([]);
  const [myChannels, setMyChannels] = useState<Channel[]>([]);
  const [personalChannel, setPersonalChannel] = useState<Channel | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<ChannelsTab>("following");
  const [showCreate, setShowCreate] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [creating, setCreating] = useState(false);
  const [msg, setMsg] = useState("");
  const [loadError, setLoadError] = useState("");
  const directoryRequest = useRef(0);

  const showMsg = (text: string) => {
    setMsg(text);
    window.setTimeout(() => setMsg(""), 3000);
  };

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [mine, personal] = await Promise.allSettled([
        channelApi.my(),
        channelApi.myPersonal(),
      ]);
      if (cancelled) return;
      const errors: unknown[] = [];
      if (mine.status === "fulfilled") {
        const list = Array.isArray(mine.value) ? mine.value : [];
        setMyChannels(list);
        // Seeing the channels list marks everything read for the dock badge.
        if (user?.id) markChannelsSeenFor(user.id, list);
      }
      else errors.push(mine.reason);
      if (personal.status === "fulfilled") setPersonalChannel(personal.value);
      else errors.push(personal.reason);
      if (errors.length) {
        setLoadError(requestErrorMessage(errors[0], "Could not load your channels."));
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Debounced directory search; also the initial load for the discover tab.
  useEffect(() => {
    const request = ++directoryRequest.current;
    setLoading(true);
    setLoadError("");
    const timer = window.setTimeout(
      () => {
        void (async () => {
          try {
            const directory = await channelApi.list(search.trim() || undefined);
            if (request !== directoryRequest.current) return;
            setChannels(directory.channels || []);
          } catch (err) {
            if (request !== directoryRequest.current) return;
            setLoadError(requestErrorMessage(err, "Could not load channels."));
          } finally {
            if (request === directoryRequest.current) setLoading(false);
          }
        })();
      },
      search.trim() ? 300 : 0
    );
    return () => {
      window.clearTimeout(timer);
      directoryRequest.current += 1;
    };
  }, [search]);

  const reload = () => {
    void (async () => {
      const [mine, personal, directory] = await Promise.allSettled([
        channelApi.my(),
        channelApi.myPersonal(),
        channelApi.list(search.trim() || undefined),
      ]);
      if (mine.status === "fulfilled") setMyChannels(Array.isArray(mine.value) ? mine.value : []);
      if (personal.status === "fulfilled") setPersonalChannel(personal.value);
      if (directory.status === "fulfilled") setChannels(directory.value.channels || []);
    })();
  };

  const handleCreate = async () => {
    if (!createName.trim() || creating) return;
    setCreating(true);
    try {
      const fd = new FormData();
      fd.append("name", createName.trim());
      if (createDesc.trim()) fd.append("description", createDesc.trim());
      const channel = await channelApi.create(fd);
      setMyChannels((prev) => (prev.some((c) => c.id === channel.id) ? prev : [channel, ...prev]));
      setChannels((prev) => (prev.some((c) => c.id === channel.id) ? prev : [channel, ...prev]));
      setShowCreate(false);
      setCreateName("");
      setCreateDesc("");
      setActiveTab("following");
      showMsg(`Created ${channel.name}`);
      onSelectChannel?.(channel);
    } catch (err: any) {
      showMsg(err?.message || "Could not create channel");
    } finally {
      setCreating(false);
    }
  };

  const markFollowing = (channel: Channel) => {
    setChannels((prev) =>
      prev.map((c) =>
        c.id === channel.id
          ? {
              ...c,
              isFollowing: true,
              _count: c._count
                ? { ...c._count, followers: (c._count.followers || 0) + 1 }
                : c._count,
            }
          : c
      )
    );
    setMyChannels((prev) =>
      prev.some((c) => c.id === channel.id)
        ? prev
        : [{ ...channel, isFollowing: true }, ...prev]
    );
  };

  const handleFollow = async (channel: Channel) => {
    try {
      await channelApi.follow(channel.id);
      markFollowing(channel);
      showMsg(`Following ${channel.name}`);
    } catch (err: any) {
      // Stale directory state: treat "already following" as success.
      if (/already following/i.test(err?.message || "")) {
        markFollowing(channel);
        showMsg(`Already following ${channel.name}`);
        return;
      }
      showMsg(err?.message || "Could not follow channel");
    }
  };

  const handleShareChannel = async (channel: Channel) => {
    const url = `${window.location.origin}/invite/channel/${encodeURIComponent(channel.id)}`;
    try {
      if (navigator.share) await navigator.share({ title: `Follow ${channel.name} on Flopram`, text: `Join me on ${channel.name}`, url });
      else {
        await navigator.clipboard.writeText(url);
        showMsg("Channel invite link copied");
      }
    } catch (error: any) {
      if (error?.name !== "AbortError") showMsg("Could not share this channel link");
    }
  };

  const handleUnfollow = async (channel: Channel) => {
    try {
      await channelApi.unfollow(channel.id);
      setChannels((prev) =>
        prev.map((c) =>
          c.id === channel.id
            ? {
                ...c,
                isFollowing: false,
                _count: c._count
                  ? { ...c._count, followers: Math.max(0, (c._count.followers || 1) - 1) }
                  : c._count,
              }
            : c
        )
      );
      setMyChannels((prev) => prev.filter((c) => c.id !== channel.id));
      showMsg(`Unfollowed ${channel.name}`);
    } catch (err: any) {
      showMsg(err?.message || "Could not unfollow channel");
    }
  };

  const followingChannels = myChannels.filter((c) => c.id !== personalChannel?.id);
  const personal = personalChannel;
  const openChannel = (channel: Channel) => onSelectChannel?.(channel);

  const renderFollowButton = (c: Channel) =>
    c.isFollowing ? (
      <button
        type="button"
        onClick={() => void handleUnfollow(c)}
        aria-label={`Unfollow ${c.name}`}
        className="px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/10 text-white/70 text-xs hover:bg-white/10 active:scale-95 transition-all flex-shrink-0"
      >
        Following
      </button>
    ) : (
      <button
        type="button"
        onClick={() => void handleFollow(c)}
        aria-label={`Follow ${c.name}`}
        className="px-4 py-1.5 rounded-full bg-white text-black text-xs font-semibold hover:bg-white/90 active:scale-95 transition-all flex-shrink-0"
      >
        Follow
      </button>
    );

  return (
    <div className="w-full max-w-2xl mx-auto h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
      <div className="px-4 pt-4 pb-3 border-b border-white/[0.06] bg-[#050508]/80 backdrop-blur-xl">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-[18px] font-semibold tracking-tight text-white">Channels</h2>
            <p className="text-xs text-white/40 mt-0.5">
              {myChannels.length} following • {channels.length} discover
            </p>
          </div>
          <button
            onClick={() => setShowCreate(!showCreate)}
            aria-label={showCreate ? "Close channel creator" : "Create channel"}
            className={`w-8 h-8 rounded-full border flex items-center justify-center transition-all active:scale-[0.96] ${
              showCreate
                ? "bg-white text-black border-white"
                : "bg-white/[0.06] border-white/[0.08] text-white/70 hover:text-white"
            }`}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 p-0.5 rounded-full bg-white/[0.05] border border-white/[0.06]">
          {(
            [
              { id: "following" as ChannelsTab, label: "Following" },
              { id: "discover" as ChannelsTab, label: "Discover" },
            ]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              aria-pressed={activeTab === item.id}
              className={`py-1.5 rounded-full text-xs font-semibold transition-all ${
                activeTab === item.id
                  ? "bg-white text-black shadow-sm"
                  : "text-white/50 hover:text-white/80"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {activeTab === "discover" && (
          <div className="relative mt-3">
            <svg
              className="w-4 h-4 text-white/30 absolute left-3.5 top-1/2 -translate-y-1/2"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search channels"
              aria-label="Search channels"
              className="w-full bg-white/[0.06] border border-white/[0.08] text-white text-sm pl-10 pr-4 py-2.5 rounded-2xl placeholder:text-white/30 shadow-inner shadow-black/10 focus:outline-none focus:bg-white/[0.08] focus:border-white/15"
            />
          </div>
        )}
      </div>

      {msg && (
        <div className="mx-3 mt-3 px-3 py-2 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs text-center">
          {msg}
        </div>
      )}
      {loadError && (
        <div
          role="alert"
          className="mx-3 mt-3 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-400/20 text-rose-200 text-xs flex items-center justify-between gap-3"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={reload}
            className="font-semibold underline underline-offset-2 flex-shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {showCreate && (
        <div className="mx-3 mt-3 p-3 rounded-2xl bg-white/[0.04] border border-white/10 backdrop-blur-xl space-y-2">
          <input
            type="text"
            placeholder="Channel name"
            value={createName}
            onChange={(e) => setCreateName(e.target.value)}
            autoFocus
            className="w-full px-4 py-2.5 rounded-full bg-white/[0.06] border border-white/[0.08] text-white text-sm placeholder:text-white/30 focus:outline-none focus:border-white/15"
          />
          <input
            type="text"
            placeholder="Description (optional)"
            value={createDesc}
            onChange={(e) => setCreateDesc(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleCreate();
            }}
            className="w-full px-4 py-2.5 rounded-full bg-white/[0.06] border border-white/[0.08] text-white text-sm placeholder:text-white/30 focus:outline-none focus:border-white/15"
          />
          <div className="flex gap-2">
            <button
              onClick={() => void handleCreate()}
              disabled={!createName.trim() || creating}
              className="flex-1 py-2.5 rounded-full bg-white text-black text-sm font-medium disabled:opacity-40 hover:bg-white/90"
            >
              {creating ? "Creating…" : "Create"}
            </button>
            <button
              onClick={() => {
                setShowCreate(false);
                setCreateName("");
                setCreateDesc("");
              }}
              className="px-4 py-2.5 rounded-full bg-white/[0.06] border border-white/10 text-white text-sm"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto">
        {activeTab === "following" ? (
          <div className="pb-3">
            {personal && (
              <>
                <div className="px-4 pt-4 pb-2 flex items-center gap-2">
                  <span className="w-1 h-1 rounded-full bg-emerald-500" />
                  <span className="text-[11px] tracking-[0.14em] uppercase font-semibold text-white/30">
                    My channel
                  </span>
                </div>
                <div className="px-3">
                  <button
                    onClick={() => openChannel(personal)}
                    className="w-full flex items-center gap-3 p-2.5 rounded-2xl bg-gradient-to-br from-emerald-500/10 to-teal-600/10 border border-emerald-500/10 hover:border-emerald-500/20 text-left transition-colors group"
                  >
                    <ChannelAvatar channel={personal} className="from-emerald-500 to-teal-600" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-white truncate">{personal.name}</p>
                      <p className="text-xs text-white/40">
                        <Followers count={personal._count?.followers} messages={personal._count?.messages} />
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-white text-black text-[11px] font-medium flex-shrink-0">
                      Open
                    </span>
                  </button>
                </div>
              </>
            )}

            {followingChannels.length > 0 && (
              <>
                <div className="px-4 pt-4 pb-2 flex items-center gap-2">
                  <span className="w-1 h-1 rounded-full bg-violet-500" />
                  <span className="text-[11px] tracking-[0.14em] uppercase font-semibold text-white/30">
                    Your channels
                  </span>
                </div>
                <div className="px-3 space-y-1">
                  {followingChannels.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center gap-1 rounded-2xl hover:bg-white/[0.04] border border-transparent hover:border-white/[0.06] transition-colors group"
                    >
                      <button
                        type="button"
                        onClick={() => openChannel(c)}
                        aria-label={`Open ${c.name}`}
                        className="flex-1 min-w-0 flex items-center gap-3 p-2.5 text-left"
                      >
                        <ChannelAvatar channel={c} />
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm font-medium text-white truncate">{c.name}</span>
                          <span className="block text-xs text-white/40">
                            <Followers count={c._count?.followers} messages={c._count?.messages} />
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={(event) => { event.stopPropagation(); void handleShareChannel(c); }}
                          aria-label={`Share ${c.name}`}
                          title="Share channel invite"
                          className="w-8 h-8 rounded-full text-white/40 hover:text-white hover:bg-white/[0.08] flex items-center justify-center flex-shrink-0"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                        <svg
                          className="w-4 h-4 text-white/20 group-hover:text-white/40 flex-shrink-0"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                        </svg>
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}

            {!personal && followingChannels.length === 0 && (
              <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
                <div className="w-16 h-16 rounded-full bg-white/[0.04] border border-white/[0.06] flex items-center justify-center mb-3">
                  <svg className="w-7 h-7 text-white/20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.2}
                      d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z"
                    />
                  </svg>
                </div>
                <p className="text-white text-sm font-medium">No channels yet</p>
                <p className="text-white/40 text-xs mt-1">Follow creators or start your own channel</p>
                <button
                  onClick={() => setActiveTab("discover")}
                  className="mt-4 px-4 py-2 rounded-full bg-white text-black text-xs font-semibold active:scale-95 transition-transform"
                >
                  Discover channels
                </button>
              </div>
            )}
          </div>
        ) : loading ? (
          <div className="p-3 space-y-3 animate-pulse">
            <div className="h-16 bg-white/[0.04] rounded-2xl" />
            <div className="h-16 bg-white/[0.04] rounded-2xl" />
            <div className="h-16 bg-white/[0.04] rounded-2xl" />
          </div>
        ) : channels.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
            <div className="w-16 h-16 rounded-full bg-white/[0.04] border border-white/[0.06] flex items-center justify-center mb-3">
              <svg className="w-7 h-7 text-white/20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.2}
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                />
              </svg>
            </div>
            <p className="text-white text-sm font-medium">
              {search.trim() ? "No channels found" : "No channels yet"}
            </p>
            <p className="text-white/40 text-xs mt-1">
              {search.trim() ? "Try a different search." : "Create the first one from the + button above."}
            </p>
          </div>
        ) : (
          <div className="p-2 space-y-1">
            {channels.map((c) => (
              <div
                key={c.id}
                className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.06] hover:bg-white/[0.05] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => openChannel(c)}
                  aria-label={`Open ${c.name}`}
                  className="flex-1 min-w-0 flex items-center gap-3 text-left"
                >
                  <ChannelAvatar channel={c} className="bg-white/[0.06] border border-white/10" />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium text-white truncate">{c.name}</span>
                    <span className="block text-xs text-white/40">
                      <Followers count={c._count?.followers} />
                    </span>
                  </span>
                </button>
                {renderFollowButton(c)}
                <button
                  type="button"
                  onClick={() => void handleShareChannel(c)}
                  aria-label={`Share ${c.name}`}
                  title="Share channel invite"
                  className="w-9 h-9 rounded-full border border-white/10 bg-white/[0.04] text-white/55 hover:text-white hover:bg-white/[0.09] flex items-center justify-center flex-shrink-0"
                >
                  <Share2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
