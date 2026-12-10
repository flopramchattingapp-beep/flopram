"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { Community, Chat, User } from "@/lib/types";
import { communityApi, chatsApi, messagesApi } from "@/lib/api";
import { friendlyError } from "@/lib/friendlyError";
import { readCache, writeCache } from "@/lib/offlineCache";
import { resolveMediaUrl } from "@/lib/media";
import MediaViewer from "./MediaViewer";
import { useAuth } from "@/hooks/useAuth";
import {
  Search,
  Plus,
  Users,
  Hash,
  Megaphone,
  CalendarDays,
  FolderOpen,
  ArrowLeft,
  Check,
  Flame,
  Sparkles,
  Compass,
  ChevronRight,
  FileText,
  ShieldCheck,
  X,
  ImagePlus,
  PartyPopper,
  Share2,
} from "lucide-react";

interface CommunitiesPanelProps {
  users: User[];
  onSelectChat?: (chat: Chat) => void;
}

const MAX_GROUPS = 50;
const MAX_MEMBERS = 1024;

/* ---------- procedural cover artwork (blue / cyan / purple families) ---------- */

const COVERS = [
  "from-[#1d4ed8] via-[#2563eb] to-[#06b6d4]",
  "from-[#6d28d9] via-[#7c3aed] to-[#2563eb]",
  "from-[#0e7490] via-[#0891b2] to-[#3b82f6]",
  "from-[#4c1d95] via-[#6d28d9] to-[#0891b2]",
  "from-[#1e40af] via-[#4f46e5] to-[#22d3ee]",
  "from-[#581c87] via-[#7c3aed] to-[#0ea5e9]",
];

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

function coverFor(id: string): string {
  return COVERS[hashStr(id || "?") % COVERS.length];
}

/* ---------- activity + ranking signals (real data only) ---------- */

function latestActivityIso(d: any): string | null {
  if (!d) return null;
  const stamps: number[] = [];
  const push = (v: any) => {
    if (!v) return;
    const t = new Date(v).getTime();
    if (!isNaN(t)) stamps.push(t);
  };
  (d.groups || []).forEach((g: any) => push(g.chat?.messages?.[0]?.createdAt));
  push(d.announcementChat?.messages?.[0]?.createdAt);
  if (stamps.length === 0) return null;
  return new Date(Math.max(...stamps)).toISOString();
}

function activityLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.now() - new Date(iso).getTime();
  if (isNaN(ms) || ms < 0) return null;
  if (ms < 5 * 60000) return "Active now";
  if (ms < 3600000) return `Active ${Math.floor(ms / 60000)}m ago`;
  if (ms < 86400000) return `Active ${Math.floor(ms / 3600000)}h ago`;
  if (ms < 7 * 86400000) return `Active ${Math.floor(ms / 86400000)}d ago`;
  return null;
}

function isNewCommunity(createdAt?: string): boolean {
  if (!createdAt) return false;
  const t = new Date(createdAt).getTime();
  return !isNaN(t) && Date.now() - t < 7 * 86400000;
}

function memberCountOf(c: any): number {
  return c?._count?.members ?? c?.members?.length ?? 0;
}

function channelCountOf(c: any): number {
  return c?._count?.groups ?? c?.groups?.length ?? 0;
}

function trendingScore(c: any, lastActive: string | null): number {
  let s = memberCountOf(c) * 3 + channelCountOf(c) * 2;
  if (isNewCommunity(c.createdAt)) s += 6;
  if (lastActive) {
    const ms = Date.now() - new Date(lastActive).getTime();
    if (!isNaN(ms) && ms < 86400000) s += 8;
  }
  return s;
}

function formatDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  return isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/* ---------- artwork primitives ---------- */

function CommunityArt({
  id,
  name,
  avatar,
  className = "h-24",
  watermark = true,
}: {
  id: string;
  name: string;
  avatar?: string | null;
  className?: string;
  watermark?: boolean;
}) {
  const initial = (name || "?").charAt(0).toUpperCase();
  return (
    <div className={`relative overflow-hidden bg-gradient-to-br ${coverFor(id)} ${className}`}>
      {avatar && (
        <img
          src={resolveMediaUrl(avatar)}
          alt=""
          className="absolute inset-0 w-full h-full object-cover opacity-40"
          loading="lazy"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" />
      <div
        className="absolute inset-0 opacity-25"
        style={{
          backgroundImage: "radial-gradient(rgba(255,255,255,0.55) 1px, transparent 1px)",
          backgroundSize: "14px 14px",
        }}
      />
      <div className="absolute -right-8 -top-10 w-44 h-44 rounded-full bg-white/15 blur-2xl" />
      <div className="absolute -left-10 -bottom-12 w-40 h-40 rounded-full bg-black/25 blur-2xl" />
      {watermark && (
        <span className="absolute -bottom-5 right-1 text-[92px] leading-none font-black text-white/15 select-none">
          {initial}
        </span>
      )}
    </div>
  );
}

function CommunityIcon({
  id,
  name,
  avatar,
  size = "md",
}: {
  id: string;
  name: string;
  avatar?: string | null;
  size?: "md" | "lg" | "sm";
}) {
  const dims =
    size === "lg" ? "w-16 h-16 text-2xl rounded-3xl" : size === "sm" ? "w-9 h-9 text-sm rounded-xl" : "w-12 h-12 text-lg rounded-2xl";
  return (
    <div
      className={`${dims} bg-gradient-to-br ${coverFor(id)} flex items-center justify-center font-bold text-white flex-shrink-0 border-2 border-[#04060d] shadow-lg overflow-hidden`}
    >
      {avatar ? (
        <img src={resolveMediaUrl(avatar)} alt="" className="w-full h-full object-cover" loading="lazy" />
      ) : (
        (name || "?").charAt(0).toUpperCase()
      )}
    </div>
  );
}

function ActivityDot({ label }: { label: string | null }) {
  if (!label) return null;
  const hot = label === "Active now";
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-white/50">
      <span className={`w-1.5 h-1.5 rounded-full ${hot ? "bg-emerald-400 animate-pulse" : "bg-cyan-300/70"}`} />
      {label}
    </span>
  );
}

/* ================= panel ================= */

type DetailTab = "channels" | "announcements" | "members" | "events" | "files";

export default function CommunitiesPanel({ users, onSelectChat }: CommunitiesPanelProps) {
  const { user } = useAuth();
  const [joined, setJoined] = useState<Community[]>([]);
  const [discoverable, setDiscoverable] = useState<Community[]>([]);
  const [selectedCommunity, setSelectedCommunity] = useState<Community | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [createAvatar, setCreateAvatar] = useState<File | null>(null);
  const [creating, setCreating] = useState(false);
  const [detail, setDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailTab, setDetailTab] = useState<DetailTab>("channels");
  const [showAddGroup, setShowAddGroup] = useState(false);
  const [myGroups, setMyGroups] = useState<Chat[]>([]);
  const [files, setFiles] = useState<any[]>([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [filesLoaded, setFilesLoaded] = useState(false);
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [lastActiveById, setLastActiveById] = useState<Record<string, string | null>>({});
  // In-app lightbox for shared community media (never the system browser).
  const [mediaViewer, setMediaViewer] = useState<{ src: string; type: "image" | "video"; alt?: string } | null>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const showMsg = (text: string) => { setMsg(text); setTimeout(() => setMsg(""), 3000); };

  // Offline-first: paint last-known communities instantly, then refresh.
  useEffect(() => {
    const cached = readCache<any>(user?.id, "communities");
    if (cached && ((cached.joined || []).length || (cached.discoverable || []).length)) {
      setJoined(cached.joined || []);
      setDiscoverable(cached.discoverable || []);
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { loadCommunities(); }, []);

  const loadCommunities = async () => {
    try {
      const data = await communityApi.list();
      setJoined(data.joined || []);
      setDiscoverable(data.discoverable || []);
      writeCache(user?.id, "communities", { joined: data.joined || [], discoverable: data.discoverable || [] });
    } catch {
      // Network unavailable: keep whatever is already on screen (cache or
      // previous fetch) instead of blanking the panel.
      if (joined.length === 0 && discoverable.length === 0) {
        const cached = readCache<any>(user?.id, "communities");
        if (cached) {
          setJoined(cached.joined || []);
          setDiscoverable(cached.discoverable || []);
        }
      }
    }
    setLoading(false);
  };

  /* Enrich featured + joined cards with real last-activity (bounded requests). */
  useEffect(() => {
    const all = [...joined, ...discoverable];
    if (all.length === 0) return;
    const ranked = [...all].sort((a, b) => memberCountOf(b) - memberCountOf(a));
    const ids = Array.from(new Set([...ranked.slice(0, 1).map((c) => c.id), ...joined.slice(0, 7).map((c) => c.id)]));
    let cancelled = false;
    (async () => {
      const entries = await Promise.all(
        ids.map(async (id) => {
          if (lastActiveById[id] !== undefined) return [id, lastActiveById[id]] as const;
          try {
            const d: any = await communityApi.get(id);
            return [id, latestActivityIso(d)] as const;
          } catch {
            return [id, null] as const;
          }
        })
      );
      if (!cancelled) {
        setLastActiveById((prev) => {
          const next = { ...prev };
          entries.forEach(([id, iso]) => { next[id] = iso; });
          return next;
        });
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joined.length, discoverable.length]);

  const loadDetail = async (id: string) => {
    setDetailLoading(true);
    try {
      const data = await communityApi.get(id);
      setDetail(data);
      setFiles([]);
      setFilesLoaded(false);
      setDetailTab("channels");
      const iso = latestActivityIso(data);
      setLastActiveById((prev) => ({ ...prev, [id]: iso }));
    } catch {}
    setDetailLoading(false);
  };

  const openCommunity = (c: Community) => {
    setSelectedCommunity(c);
    loadDetail(c.id);
  };

  const closeDetail = () => {
    setSelectedCommunity(null);
    setDetail(null);
    setFiles([]);
    setFilesLoaded(false);
    setShowAddGroup(false);
  };

  const loadFiles = async () => {
    if (!detail || filesLoaded || filesLoading) return;
    setFilesLoading(true);
    try {
      const chatIds = [
        detail.announcementChatId,
        ...((detail.groups || []).map((g: any) => g.chatId)),
      ].filter(Boolean).slice(0, 4);
      const results = await Promise.all(chatIds.map((id) => messagesApi.getMedia(id).catch(() => [])));
      const merged = results
        .flat()
        .filter((m: any) => m?.fileUrl)
        .sort((a: any, b: any) => +new Date(b.createdAt) - +new Date(a.createdAt))
        .slice(0, 30);
      setFiles(merged);
    } catch {}
    setFilesLoading(false);
    setFilesLoaded(true);
  };

  useEffect(() => {
    if (detailTab === "files" && detail) loadFiles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailTab, detail?.id]);

  const handleCreate = async () => {
    if (!createName.trim() || creating) return;
    setCreating(true);
    try {
      const fd = new FormData();
      fd.append("name", createName.trim());
      if (createDesc.trim()) fd.append("description", createDesc.trim());
      if (createAvatar) fd.append("avatar", createAvatar);
      const community = await communityApi.create(fd);
      setJoined((prev) => [{ ...community, members: [], groups: [] } as any, ...prev]);
      setShowCreate(false); setCreateName(""); setCreateDesc(""); setCreateAvatar(null);
      showMsg("Community created");
    } catch (err: any) { showMsg(friendlyError(err, "Could not create community")); }
    setCreating(false);
  };

  const handleJoin = async (id: string) => {
    setJoiningId(id);
    try {
      await communityApi.join(id);
      const c = discoverable.find((d) => d.id === id);
      if (c) {
        setJoined((prev) => [{ ...c } as Community, ...prev]);
        setDiscoverable((prev) => prev.filter((d) => d.id !== id));
      }
      if (detail?.id === id) loadDetail(id);
      showMsg("Welcome in — you joined the community");
    } catch (err: any) { showMsg(friendlyError(err, "Could not join")); }
    setJoiningId(null);
  };

  const handleShareCommunity = async (community: Community) => {
    const url = `${window.location.origin}/invite/community/${encodeURIComponent(community.id)}`;
    try {
      if (navigator.share) await navigator.share({ title: `Join ${community.name} on Flopram`, text: community.description || `Join the ${community.name} community`, url });
      else {
        await navigator.clipboard.writeText(url);
        showMsg("Community invite link copied");
      }
    } catch (error: any) {
      if (error?.name !== "AbortError") showMsg("Could not share this community link");
    }
  };

  const handleLeave = async (id: string) => {
    try {
      await communityApi.leave(id);
      setJoined((prev) => prev.filter((c) => c.id !== id));
      if (detail) {
        const { id: did, name, description, avatar, createdAt, _count } = detail;
        setDiscoverable((prev) => [{ id: did, name, description, avatar, createdAt, _count } as any, ...prev]);
      }
      closeDetail();
      showMsg("You left the community");
    } catch (err: any) { showMsg(friendlyError(err, "Could not leave")); }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this community? Its groups stay, but the community is gone for everyone.")) return;
    try {
      await communityApi.delete(id);
      setJoined((prev) => prev.filter((c) => c.id !== id));
      setDiscoverable((prev) => prev.filter((c) => c.id !== id));
      closeDetail();
      showMsg("Community deleted");
    } catch (err: any) { showMsg(friendlyError(err, "Could not delete")); }
  };

  const handleAddGroup = async (chatId: string) => {
    if (!selectedCommunity) return;
    try {
      await communityApi.addGroup(selectedCommunity.id, chatId);
      loadDetail(selectedCommunity.id);
      setShowAddGroup(false);
      showMsg("Channel added");
    } catch (err: any) { showMsg(friendlyError(err, "Could not add channel")); }
  };

  const handleRemoveGroup = async (chatId: string) => {
    if (!selectedCommunity) return;
    try {
      await communityApi.removeGroup(selectedCommunity.id, chatId);
      loadDetail(selectedCommunity.id);
      showMsg("Channel removed");
    } catch (err: any) { showMsg(friendlyError(err, "Could not remove channel")); }
  };

  const openMyGroups = async () => {
    try {
      const data = await chatsApi.list();
      setMyGroups(data.filter((c: Chat) => c.isGroup));
    } catch {}
  };

  const myRole = (c: Community) =>
    (c.members as any[])?.find((m: any) => (m.userId || m.user?.id) === user?.id)?.role ||
    (detail?.id === c.id && detail?.isAdmin ? "admin" : "member");

  const allCommunities = useMemo(() => [...joined, ...discoverable], [joined, discoverable]);

  const featured = useMemo(() => {
    if (allCommunities.length === 0) return null;
    return [...allCommunities].sort((a, b) => memberCountOf(b) - memberCountOf(a))[0];
  }, [allCommunities]);

  const trending = useMemo(
    () =>
      [...allCommunities]
        .sort((a, b) => trendingScore(b, lastActiveById[b.id] ?? null) - trendingScore(a, lastActiveById[a.id] ?? null))
        .slice(0, 5),
    [allCommunities, lastActiveById]
  );

  const filteredDiscover = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = discoverable.filter((c) => c.id !== featured?.id);
    if (!q) return base;
    return base.filter(
      (c) => c.name.toLowerCase().includes(q) || (c.description || "").toLowerCase().includes(q)
    );
  }, [discoverable, featured, query]);

  const filteredJoined = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return joined;
    return joined.filter(
      (c) => c.name.toLowerCase().includes(q) || (c.description || "").toLowerCase().includes(q)
    );
  }, [joined, query]);

  const isJoined = (id: string) => joined.some((c) => c.id === id);

  /* ================= detail page ================= */

  if (selectedCommunity) {
    const d = detail;
    const members: any[] = d?.members || [];
    const onlineCount = members.filter((m) => m.user?.online).length;
    const groups: any[] = d?.groups || [];
    const latestMsg = d?.announcementChat?.messages?.[0];
    const activity = activityLabel(d ? latestActivityIso(d) : lastActiveById[selectedCommunity.id]);
    const memberCount = d ? memberCountOf(d) : memberCountOf(selectedCommunity);
    const channelCount = d ? channelCountOf(d) : channelCountOf(selectedCommunity);
    const joinedHere = d ? !!d.isMember : isJoined(selectedCommunity.id);
    const adminHere = d ? !!d.isAdmin : myRole(selectedCommunity) === "admin";
    const creatorHere = d ? d.creatorId === user?.id : false;
    const imageFiles = files.filter((m) => m.type === "image" || m.type === "video");
    const docFiles = files.filter((m) => m.type !== "image" && m.type !== "video");

    const tabs: { id: DetailTab; label: string; Icon: typeof Hash; count?: number }[] = [
      { id: "channels", label: "Channels", Icon: Hash, count: channelCount },
      { id: "announcements", label: "Announcements", Icon: Megaphone },
      { id: "members", label: "Members", Icon: Users, count: memberCount },
      { id: "events", label: "Events", Icon: CalendarDays },
      { id: "files", label: "Files", Icon: FolderOpen, count: filesLoaded ? files.length : undefined },
    ];

    return (
      <div className="w-full h-full min-h-0 bg-[#04060d] border-r border-white/[0.06] flex flex-col relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none">
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(100% 50% at 50% -10%, rgba(34,211,238,0.07), transparent 60%), radial-gradient(80% 40% at 90% 110%, rgba(139,92,246,0.08), transparent 60%), linear-gradient(180deg, #070b16 0%, #04060d 60%, #020409 100%)",
            }}
          />
        </div>

        <div className="relative flex-1 min-h-0 overflow-y-auto">
          {/* header artwork */}
          <div className="relative">
            <CommunityArt
              id={selectedCommunity.id}
              name={d?.name || selectedCommunity.name}
              avatar={d?.avatar ?? selectedCommunity.avatar}
              className="h-36"
            />
            <button
              onClick={closeDetail}
              aria-label="Back to communities"
              className="absolute top-3 left-3 w-9 h-9 rounded-full bg-black/45 border border-white/15 backdrop-blur-md flex items-center justify-center text-white hover:bg-black/60 active:scale-95 transition-all"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            {isNewCommunity(d?.createdAt || selectedCommunity.createdAt) && (
              <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-cyan-400/90 text-[#04060d] text-[10px] font-bold tracking-wide">
                NEW
              </span>
            )}
            <div className="absolute -bottom-7 left-4">
              <CommunityIcon
                id={selectedCommunity.id}
                name={d?.name || selectedCommunity.name}
                avatar={d?.avatar ?? selectedCommunity.avatar}
                size="lg"
              />
            </div>
          </div>

          {/* identity */}
          <div className="px-4 pt-10 pb-3">
            <h2 className="text-white font-bold text-xl tracking-tight leading-tight">
              {d?.name || selectedCommunity.name}
            </h2>
            {(d?.description || selectedCommunity.description) && (
              <p className="text-white/55 text-[13px] leading-relaxed mt-1">
                {d?.description || selectedCommunity.description}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mt-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs text-white/60">
                <Users className="w-3.5 h-3.5 text-cyan-300" />
                {memberCount} member{memberCount === 1 ? "" : "s"}
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs text-white/60">
                <Hash className="w-3.5 h-3.5 text-violet-300" />
                {channelCount} channel{channelCount === 1 ? "" : "s"}
              </span>
              {onlineCount > 0 && (
                <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  {onlineCount} online
                </span>
              )}
              <ActivityDot label={activity} />
            </div>
            <button
              type="button"
              onClick={() => void handleShareCommunity(selectedCommunity)}
              className="mt-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-4 py-2 text-xs font-semibold text-white/75 hover:bg-white/[0.09] hover:text-white transition-colors"
            >
              <Share2 className="w-3.5 h-3.5" /> Share community invite
            </button>

            {/* join / leave controls */}
            <div className="mt-3.5">
              {!joinedHere ? (
                <button
                  onClick={() => handleJoin(selectedCommunity.id)}
                  disabled={joiningId === selectedCommunity.id}
                  className="w-full py-3 rounded-full bg-gradient-to-r from-[#2f7bff] via-[#0ea5e9] to-[#22d3ee] text-white text-sm font-semibold hover:brightness-110 active:scale-[0.99] transition-all disabled:opacity-50 shadow-[0_10px_30px_-10px_rgba(47,123,255,0.6)]"
                >
                  {joiningId === selectedCommunity.id ? "Joining…" : `Join ${d?.name || selectedCommunity.name}`}
                </button>
              ) : !adminHere ? (
                <button
                  onClick={() => handleLeave(selectedCommunity.id)}
                  className="w-full py-2.5 rounded-full bg-white/[0.05] border border-white/10 text-white/60 text-sm font-medium hover:text-white hover:bg-white/[0.09] transition-colors"
                >
                  Leave community
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs font-medium">
                    <Check className="w-3.5 h-3.5" /> {creatorHere ? "Owner" : "Admin"}
                  </span>
                  {!creatorHere && (
                    <button
                      onClick={() => handleLeave(selectedCommunity.id)}
                      className="px-3 py-2 rounded-full bg-white/[0.05] border border-white/10 text-white/60 text-xs hover:text-white transition-colors"
                    >
                      Leave
                    </button>
                  )}
                  {creatorHere && (
                    <button
                      onClick={() => handleDelete(selectedCommunity.id)}
                      className="ml-auto px-3 py-2 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 text-xs hover:bg-red-500/15 transition-colors"
                    >
                      Delete
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {msg && (
            <div className="mx-4 mb-2 px-3 py-2 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs text-center">
              {msg}
            </div>
          )}

          {detailLoading ? (
            <div className="flex items-center justify-center h-40">
              <div className="w-7 h-7 border-2 border-cyan-400/20 border-t-cyan-300 rounded-full animate-spin" />
            </div>
          ) : d ? (
            <>
              {/* tabs */}
              <div className="sticky top-0 z-10 px-3 pt-1 pb-2 bg-[#04060d]/85 backdrop-blur-xl">
                <div className="flex gap-1 p-1 rounded-full bg-white/[0.04] border border-white/[0.07] overflow-x-auto">
                  {tabs.map(({ id, label, Icon, count }) => (
                    <button
                      key={id}
                      onClick={() => setDetailTab(id)}
                      className={`flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-medium whitespace-nowrap transition-all ${
                        detailTab === id
                          ? "bg-gradient-to-r from-[#2f7bff]/30 to-[#22d3ee]/20 border border-cyan-300/25 text-white"
                          : "text-white/45 hover:text-white/75 border border-transparent"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {label}
                      {typeof count === "number" && (
                        <span className="text-[10px] tabular-nums opacity-70">{count}</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div className="px-3 pb-6">
                {detailTab === "channels" && (
                  <div className="space-y-1.5 pt-1">
                    {adminHere && channelCount < MAX_GROUPS && (
                      <button
                        onClick={() => { openMyGroups(); setShowAddGroup(true); }}
                        className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl border border-dashed border-cyan-300/25 bg-cyan-400/[0.05] text-cyan-200 text-[13px] font-medium hover:bg-cyan-400/[0.1] transition-colors"
                      >
                        <Plus className="w-4 h-4" /> Add a channel
                      </button>
                    )}
                    {showAddGroup && (
                      <div className="p-3 rounded-2xl bg-[#0b1120]/90 border border-white/10">
                        <p className="text-xs font-medium text-white mb-2">Link one of your groups</p>
                        {myGroups.filter((g) => !groups.some((cg: any) => cg.chatId === g.id)).length === 0 && (
                          <p className="text-xs text-white/35 py-2">No unlinked groups.</p>
                        )}
                        {myGroups
                          .filter((g) => !groups.some((cg: any) => cg.chatId === g.id))
                          .map((g) => (
                            <button
                              key={g.id}
                              onClick={() => handleAddGroup(g.id)}
                              className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/[0.05] text-sm text-white/80"
                            >
                              {g.name || "Unnamed Group"}
                            </button>
                          ))}
                        <button onClick={() => setShowAddGroup(false)} className="text-xs text-white/40 mt-2 hover:text-white px-3">
                          Cancel
                        </button>
                      </div>
                    )}
                    {groups.length === 0 && (
                      <p className="text-center text-white/30 text-xs py-8">No channels yet.</p>
                    )}
                    {groups.map((cg: any) => {
                      const last = cg.chat?.messages?.[0];
                      return (
                        <div
                          key={cg.id}
                          className="flex items-center gap-2 p-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.06] hover:border-cyan-300/20 hover:bg-white/[0.05] transition-colors group"
                        >
                          <button onClick={() => onSelectChat?.(cg.chat)} className="flex-1 flex items-center gap-3 text-left min-w-0">
                            <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#2f7bff]/30 to-[#22d3ee]/20 border border-white/10 flex items-center justify-center flex-shrink-0">
                              <Hash className="w-4 h-4 text-cyan-200" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-medium text-white truncate">
                                {cg.chat?.name || "Unnamed"}
                              </span>
                              <span className="block text-xs text-white/40 truncate">
                                {last
                                  ? `${last.sender?.username || "Someone"}: ${last.text || "Media"}`
                                  : `${cg.chat?._count?.members ?? 0}/${MAX_MEMBERS} members`}
                              </span>
                            </span>
                            <ChevronRight className="w-4 h-4 text-white/25 flex-shrink-0" />
                          </button>
                          {adminHere && (
                            <button
                              onClick={() => handleRemoveGroup(cg.chatId)}
                              aria-label="Remove channel"
                              className="opacity-0 group-hover:opacity-100 w-7 h-7 rounded-full bg-white/5 flex items-center justify-center text-white/40 hover:text-red-400 transition-all flex-shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {detailTab === "announcements" && (
                  <div className="pt-1 space-y-2">
                    {d.announcementChat ? (
                      <>
                        <button
                          onClick={() => onSelectChat?.(d.announcementChat)}
                          className="w-full flex items-center gap-3 p-3 rounded-2xl bg-gradient-to-br from-amber-500/[0.1] to-orange-500/[0.05] border border-amber-400/15 hover:border-amber-300/30 text-left transition-colors"
                        >
                          <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center flex-shrink-0">
                            <Megaphone className="w-5 h-5 text-white" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-semibold text-white truncate">
                              {d.announcementChat.name}
                            </span>
                            <span className="block text-[11px] text-amber-200/60">Admin broadcast · tap to open</span>
                          </span>
                          <ChevronRight className="w-4 h-4 text-white/25 flex-shrink-0" />
                        </button>
                        {latestMsg ? (
                          <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.06]">
                            <p className="text-[11px] tracking-[0.12em] uppercase font-semibold text-white/30 mb-1.5">
                              Latest · {formatDate(latestMsg.createdAt)}
                            </p>
                            <p className="text-sm text-white/85 leading-relaxed whitespace-pre-wrap break-words">
                              {latestMsg.text || "Media"}
                            </p>
                            <p className="text-[11px] text-white/35 mt-1.5">— {latestMsg.sender?.username || "Admin"}</p>
                          </div>
                        ) : (
                          <p className="text-center text-white/30 text-xs py-6">No announcements yet.</p>
                        )}
                      </>
                    ) : (
                      <p className="text-center text-white/30 text-xs py-6">No announcement channel.</p>
                    )}
                  </div>
                )}

                {detailTab === "members" && (
                  <div className="pt-1">
                    <p className="text-[11px] text-white/35 px-1 pb-2">
                      {memberCount} member{memberCount === 1 ? "" : "s"}
                      {onlineCount > 0 && ` · ${onlineCount} online now`}
                    </p>
                    <div className="space-y-0.5">
                      {members.slice(0, 80).map((m: any) => (
                        <div key={m.id} className="flex items-center gap-3 p-2 rounded-xl hover:bg-white/[0.03]">
                          <div className="relative flex-shrink-0">
                            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#2f7bff]/40 to-[#7c3aed]/40 border border-white/10 flex items-center justify-center text-xs font-bold text-white overflow-hidden">
                              {m.user?.avatar ? (
                                <img src={resolveMediaUrl(m.user.avatar)} alt="" className="w-full h-full object-cover" loading="lazy" />
                              ) : (
                                (m.user?.username || "?").charAt(0).toUpperCase()
                              )}
                            </div>
                            {m.user?.online && (
                              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#04060d]" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm text-white truncate">
                              {m.user?.username || "Unknown"}
                              {m.userId === user?.id && <span className="text-white/30"> · you</span>}
                            </p>
                          </div>
                          {m.role === "admin" && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-500/15 border border-violet-400/25 text-violet-200 text-[10px] font-medium">
                              <ShieldCheck className="w-3 h-3" /> Admin
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {detailTab === "events" && (
                  <div className="pt-1 space-y-2">
                    <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.06] text-center">
                      <span className="w-11 h-11 mx-auto rounded-2xl bg-gradient-to-br from-cyan-500/25 to-violet-500/25 border border-white/10 flex items-center justify-center">
                        <CalendarDays className="w-5 h-5 text-cyan-200" />
                      </span>
                      <p className="text-white text-sm font-medium mt-2.5">No upcoming events</p>
                      <p className="text-white/35 text-xs mt-1 leading-relaxed">
                        New gatherings will appear here. Watch Announcements for the latest.
                      </p>
                    </div>
                    <div className="p-3 rounded-2xl bg-white/[0.02] border border-white/[0.05]">
                      <p className="text-[11px] tracking-[0.12em] uppercase font-semibold text-white/30 px-1 mb-1.5">
                        Milestones
                      </p>
                      <div className="flex items-center gap-3 p-2">
                        <span className="w-2 h-2 rounded-full bg-gradient-to-br from-cyan-300 to-violet-400 flex-shrink-0 ml-1" />
                        <div>
                          <p className="text-[13px] text-white/80 flex items-center gap-1.5"><PartyPopper className="w-3.5 h-3.5 text-amber-300 flex-shrink-0" /> {d.name} was founded</p>
                          <p className="text-[11px] text-white/35">{formatDate(d.createdAt)}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 p-2">
                        <span className="w-2 h-2 rounded-full bg-gradient-to-br from-[#2f7bff] to-[#22d3ee] flex-shrink-0 ml-1" />
                        <div>
                          <p className="text-[13px] text-white/80">
                            {memberCount} member{memberCount === 1 ? "" : "s"} and counting
                          </p>
                          <p className="text-[11px] text-white/35">{channelCount} channels live</p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {detailTab === "files" && (
                  <div className="pt-1">
                    {filesLoading ? (
                      <div className="grid grid-cols-3 gap-1.5">
                        {[0, 1, 2, 3, 4, 5].map((i) => (
                          <div key={i} className="aspect-square rounded-xl bg-white/[0.04] animate-pulse" />
                        ))}
                      </div>
                    ) : files.length === 0 ? (
                      <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.06] text-center">
                        <span className="w-11 h-11 mx-auto rounded-2xl bg-white/[0.05] border border-white/10 flex items-center justify-center">
                          <FolderOpen className="w-5 h-5 text-white/30" />
                        </span>
                        <p className="text-white text-sm font-medium mt-2.5">No files yet</p>
                        <p className="text-white/35 text-xs mt-1">Photos and documents shared in channels land here.</p>
                      </div>
                    ) : (
                      <>
                        {imageFiles.length > 0 && (
                          <>
                            <p className="text-[11px] tracking-[0.12em] uppercase font-semibold text-white/30 px-1 pb-2">
                              Photos & videos · {imageFiles.length}
                            </p>
                            <div className="grid grid-cols-3 gap-1.5">
                              {imageFiles.map((m: any) => (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() =>
                                    setMediaViewer({
                                      src: resolveMediaUrl(m.fileUrl),
                                      type: m.type === "image" ? "image" : "video",
                                      alt: m.fileName || "",
                                    })
                                  }
                                  className="aspect-square rounded-xl overflow-hidden bg-white/[0.04] border border-white/[0.06] block"
                                >
                                  {m.type === "image" ? (
                                    <img src={resolveMediaUrl(m.fileUrl)} alt={m.fileName || ""} loading="lazy" className="w-full h-full object-cover" />
                                  ) : (
                                    <video src={resolveMediaUrl(m.fileUrl)} className="w-full h-full object-cover" preload="metadata" />
                                  )}
                                </button>
                              ))}
                            </div>
                          </>
                        )}
                        {docFiles.length > 0 && (
                          <>
                            <p className="text-[11px] tracking-[0.12em] uppercase font-semibold text-white/30 px-1 pb-2 pt-4">
                              Documents & audio · {docFiles.length}
                            </p>
                            <div className="space-y-1.5">
                              {docFiles.map((m: any) => (
                                <a
                                  key={m.id}
                                  href={resolveMediaUrl(m.fileUrl)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.06] hover:border-cyan-300/20 transition-colors"
                                >
                                  <span className="w-9 h-9 rounded-xl bg-[#2f7bff]/15 border border-[#2f7bff]/20 flex items-center justify-center flex-shrink-0">
                                    <FileText className="w-4 h-4 text-[#8db4ff]" />
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block text-[13px] text-white truncate">
                                      {m.fileName || (m.type === "audio" ? "Voice note" : "Document")}
                                    </span>
                                    <span className="block text-[11px] text-white/35">{formatDate(m.createdAt)}</span>
                                  </span>
                                </a>
                              ))}
                            </div>
                          </>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            <button onClick={() => loadDetail(selectedCommunity.id)} className="w-full p-8 text-center text-sm text-white/40 hover:text-white">
              Tap to load details
            </button>
          )}
        </div>
      </div>
    );
  }

  /* ================= discovery home ================= */

  const renderCardButton = (c: Community) => {
    if (isJoined(c.id)) {
      return (
        <button
          onClick={() => openCommunity(c)}
          className="px-4 py-2 rounded-full bg-white/[0.07] border border-white/10 text-white text-xs font-semibold hover:bg-white/[0.12] active:scale-95 transition-all flex-shrink-0"
        >
          Open
        </button>
      );
    }
    return (
      <button
        onClick={() => handleJoin(c.id)}
        disabled={joiningId === c.id}
        className="px-4 py-2 rounded-full bg-gradient-to-r from-[#2f7bff] to-[#0ea5e9] text-white text-xs font-semibold hover:brightness-110 active:scale-95 transition-all disabled:opacity-50 flex-shrink-0 shadow-[0_8px_20px_-8px_rgba(47,123,255,0.7)]"
      >
        {joiningId === c.id ? "Joining…" : "Join"}
      </button>
    );
  };

  const renderRichCard = (c: any, large = false) => {
    const activity = activityLabel(lastActiveById[c.id] ?? null);
    return (
      <div
        key={c.id}
        className="rounded-3xl overflow-hidden bg-white/[0.03] border border-white/[0.07] hover:border-cyan-300/20 transition-colors animate-rise"
      >
        <button onClick={() => openCommunity(c)} className="block w-full text-left">
          <CommunityArt id={c.id} name={c.name} avatar={c.avatar} className={large ? "h-28" : "h-20"} />
        </button>
        <div className="px-3.5 pb-3.5">
          {/* relative: the art's positioned overlays would otherwise paint
              over this non-positioned row and clip the icon/badge. */}
          <div className="relative flex items-end gap-2.5 -mt-6 mb-2">
            <CommunityIcon id={c.id} name={c.name} avatar={c.avatar} />
            <div className="flex-1 min-w-0 pb-0.5" />
            {isJoined(c.id) ? (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-[10px] font-medium mb-1">
                <Check className="w-3 h-3" /> Joined
              </span>
            ) : (
              isNewCommunity(c.createdAt) && (
                <span className="px-2 py-1 rounded-full bg-cyan-400/15 border border-cyan-300/25 text-cyan-200 text-[10px] font-bold tracking-wide mb-1">
                  NEW
                </span>
              )
            )}
          </div>
          <button onClick={() => openCommunity(c)} className="block w-full text-left group">
            <p className="text-white font-semibold text-[15px] tracking-tight truncate group-hover:text-cyan-100 transition-colors">
              {c.name}
            </p>
            {c.description && (
              <p className="text-white/45 text-xs leading-relaxed mt-0.5 line-clamp-2">{c.description}</p>
            )}
          </button>
          <div className="flex items-center gap-3 mt-2">
            <span className="inline-flex items-center gap-1 text-[11px] text-white/50">
              <Users className="w-3 h-3 text-cyan-300/80" />
              {memberCountOf(c)}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] text-white/50">
              <Hash className="w-3 h-3 text-violet-300/80" />
              {channelCountOf(c)}
            </span>
            <ActivityDot label={activity} />
            <span className="flex-1" />
            {renderCardButton(c)}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="w-full h-full min-h-0 bg-[#04060d] border-r border-white/[0.06] flex flex-col relative overflow-hidden">
      <div className="absolute inset-0 pointer-events-none">
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(100% 45% at 50% -5%, rgba(47,123,255,0.1), transparent 60%), radial-gradient(70% 35% at 95% 105%, rgba(139,92,246,0.08), transparent 60%), linear-gradient(180deg, #070b16 0%, #04060d 60%, #020409 100%)",
          }}
        />
      </div>

      {/* header */}
      <div className="relative px-4 sm:px-5 pt-5 pb-3 flex-shrink-0">
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-[10px] font-bold tracking-[0.28em] text-cyan-300/80">COMMUNITIES</p>
            <h2 className="text-[22px] font-bold tracking-tight text-white leading-tight mt-1">Communities</h2>
            <p className="text-[13px] text-white/45 mt-0.5">Find people, ideas and places to belong.</p>
          </div>
          <button
            onClick={() => setShowCreate(!showCreate)}
            aria-label="Create community"
            className={`w-10 h-10 rounded-full border flex items-center justify-center transition-all active:scale-95 flex-shrink-0 ${
              showCreate ? "bg-white text-black border-white" : "bg-white/[0.06] border-white/10 text-white/70 hover:text-white hover:bg-white/10"
            }`}
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>
        <div className="relative mt-3.5">
          <Search className="w-4 h-4 text-white/30 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search communities…"
            className="w-full pl-10 pr-4 py-2.5 rounded-full bg-white/[0.05] border border-white/[0.08] text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-300/40 focus:bg-white/[0.07]"
          />
        </div>
      </div>

      {msg && (
        <div className="relative mx-4 mb-2 px-3 py-2 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs text-center flex-shrink-0">
          {msg}
        </div>
      )}

      {showCreate && (
        <div className="relative mx-4 mb-2 p-4 rounded-3xl bg-[#0b1120]/90 border border-white/10 backdrop-blur-xl space-y-2.5 flex-shrink-0 animate-pop-in">
          <p className="text-white text-sm font-semibold">Start a community</p>
          <div className="flex items-center gap-3">
            <button
              onClick={() => avatarInputRef.current?.click()}
              aria-label="Add community icon"
              className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#2f7bff]/30 to-[#7c3aed]/30 border border-dashed border-white/20 flex items-center justify-center overflow-hidden flex-shrink-0 hover:border-cyan-300/40 transition-colors"
            >
              {createAvatar ? (
                <img src={URL.createObjectURL(createAvatar)} alt="" className="w-full h-full object-cover" />
              ) : (
                <ImagePlus className="w-5 h-5 text-white/40" />
              )}
            </button>
            <div className="flex-1 min-w-0">
              <input
                type="text"
                placeholder="Community name"
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                autoFocus
                maxLength={60}
                className="w-full px-4 py-2.5 rounded-2xl bg-white/[0.05] border border-white/10 text-white text-sm placeholder:text-white/30 focus:outline-none focus:border-cyan-300/40"
              />
            </div>
          </div>
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => setCreateAvatar(e.target.files?.[0] || null)}
          />
          <input
            type="text"
            placeholder="What is it about? (optional)"
            value={createDesc}
            onChange={(e) => setCreateDesc(e.target.value)}
            maxLength={160}
            className="w-full px-4 py-2.5 rounded-2xl bg-white/[0.05] border border-white/10 text-white text-sm placeholder:text-white/30 focus:outline-none focus:border-cyan-300/40"
          />
          <div className="flex gap-2">
            <button
              onClick={handleCreate}
              disabled={!createName.trim() || creating}
              className="flex-1 py-2.5 rounded-full bg-gradient-to-r from-[#2f7bff] to-[#0ea5e9] text-white text-sm font-semibold disabled:opacity-40 hover:brightness-110 active:scale-[0.99] transition-all"
            >
              {creating ? "Creating…" : "Create"}
            </button>
            <button
              onClick={() => { setShowCreate(false); setCreateName(""); setCreateDesc(""); setCreateAvatar(null); }}
              className="px-4 py-2.5 rounded-full bg-white/[0.06] border border-white/10 text-white text-sm"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* discovery sections */}
      <div className="relative flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 pb-8">
        {loading ? (
          <div className="space-y-3 pt-2">
            <div className="h-44 rounded-3xl bg-white/[0.04] animate-pulse" />
            <div className="h-32 rounded-3xl bg-white/[0.04] animate-pulse" />
            <div className="h-32 rounded-3xl bg-white/[0.04] animate-pulse" />
          </div>
        ) : allCommunities.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
            <span className="w-16 h-16 rounded-3xl bg-gradient-to-br from-[#2f7bff]/25 to-[#7c3aed]/25 border border-white/10 flex items-center justify-center mb-4">
              <Compass className="w-7 h-7 text-cyan-200" />
            </span>
            <p className="text-white text-[15px] font-semibold">No communities yet</p>
            <p className="text-white/40 text-xs mt-1 max-w-[240px] leading-relaxed">
              Be the first — start a place for people, ideas and things you love.
            </p>
            <button
              onClick={() => setShowCreate(true)}
              className="mt-4 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#2f7bff] to-[#0ea5e9] text-white text-[13px] font-semibold hover:brightness-110 active:scale-95 transition-all"
            >
              Create one
            </button>
          </div>
        ) : (
          <>
            {/* Featured */}
            {featured && !query.trim() && (
              <section className="pt-1">
                <div className="flex items-center gap-2 pb-2.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <h3 className="text-[11px] tracking-[0.16em] uppercase font-bold text-white/40">Featured</h3>
                </div>
                {renderRichCard(featured, true)}
              </section>
            )}

            {/* My Communities */}
            {filteredJoined.length > 0 && (
              <section className="pt-5">
                <div className="flex items-center gap-2 pb-2.5">
                  <Users className="w-3.5 h-3.5 text-emerald-300" />
                  <h3 className="text-[11px] tracking-[0.16em] uppercase font-bold text-white/40">
                    My Communities · {filteredJoined.length}
                  </h3>
                </div>
                <div className="flex gap-2.5 overflow-x-auto pb-2 -mx-1 px-1 snap-x">
                  {filteredJoined.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => openCommunity(c)}
                      className="snap-start flex-shrink-0 w-[172px] rounded-3xl overflow-hidden bg-white/[0.03] border border-white/[0.07] hover:border-emerald-300/25 text-left transition-colors"
                    >
                      <CommunityArt id={c.id} name={c.name} avatar={c.avatar} className="h-16" watermark={false} />
                      <div className="p-3">
                        <div className="relative flex items-center gap-2 -mt-7 mb-1.5">
                          <CommunityIcon id={c.id} name={c.name} avatar={c.avatar} size="sm" />
                        </div>
                        <p className="text-white text-[13px] font-semibold truncate">{c.name}</p>
                        <p className="text-white/40 text-[11px] mt-0.5">
                          {memberCountOf(c)} members · {channelCountOf(c)} channels
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Discover */}
            {filteredDiscover.length > 0 && (
              <section className="pt-5">
                <div className="flex items-center gap-2 pb-2.5">
                  <Compass className="w-3.5 h-3.5 text-cyan-300" />
                  <h3 className="text-[11px] tracking-[0.16em] uppercase font-bold text-white/40">
                    Discover · {filteredDiscover.length}
                  </h3>
                </div>
                <div className="space-y-3">
                  {filteredDiscover.map((c) => renderRichCard(c))}
                </div>
              </section>
            )}

            {/* Trending */}
            {trending.length > 1 && !query.trim() && (
              <section className="pt-5">
                <div className="flex items-center gap-2 pb-2.5">
                  <Flame className="w-3.5 h-3.5 text-orange-300" />
                  <h3 className="text-[11px] tracking-[0.16em] uppercase font-bold text-white/40">Trending</h3>
                </div>
                <div className="rounded-3xl bg-white/[0.02] border border-white/[0.06] divide-y divide-white/[0.05] overflow-hidden">
                  {trending.map((c, i) => (
                    <button
                      key={c.id}
                      onClick={() => openCommunity(c)}
                      className="w-full flex items-center gap-3 p-3 hover:bg-white/[0.04] text-left transition-colors"
                    >
                      <span
                        className={`w-6 text-center text-sm font-black tabular-nums ${
                          i === 0 ? "text-amber-300" : i === 1 ? "text-cyan-200" : i === 2 ? "text-violet-300" : "text-white/25"
                        }`}
                      >
                        {i + 1}
                      </span>
                      <CommunityIcon id={c.id} name={c.name} avatar={c.avatar} size="sm" />
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13px] font-medium text-white truncate">{c.name}</span>
                        <span className="block text-[11px] text-white/40">
                          {memberCountOf(c)} members
                          {(() => {
                            const a = activityLabel(lastActiveById[c.id] ?? null);
                            return a ? ` · ${a}` : "";
                          })()}
                        </span>
                      </span>
                      {isJoined(c.id) ? (
                        <span className="inline-flex items-center gap-1 text-emerald-300 text-[11px] font-medium flex-shrink-0">
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      ) : (
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) => { e.stopPropagation(); handleJoin(c.id); }}
                          onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); handleJoin(c.id); } }}
                          className="px-3.5 py-1.5 rounded-full bg-white/[0.07] border border-white/10 text-white text-[11px] font-semibold hover:bg-white/[0.12] active:scale-95 transition-all flex-shrink-0"
                        >
                          Join
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {query.trim() && filteredJoined.length === 0 && filteredDiscover.length === 0 && (
              <div className="py-14 text-center">
                <p className="text-white text-sm font-medium">No matches for “{query.trim()}”</p>
                <p className="text-white/35 text-xs mt-1">Try another name — or start it yourself.</p>
              </div>
            )}
          </>
        )}
      </div>

      {mediaViewer && (
        <MediaViewer
          src={mediaViewer.src}
          type={mediaViewer.type}
          alt={mediaViewer.alt}
          onClose={() => setMediaViewer(null)}
        />
      )}
    </div>
  );
}
