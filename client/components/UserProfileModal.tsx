"use client";

import { User } from "@/lib/types";
import { useState, useEffect, useMemo } from "react";
import { messagesApi, channelApi, chatsApi, authApi, chatExtrasApi } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import {
  X, Eye, Hash, Send, Phone, Video, Ban, Pencil, Check, ArrowLeft,
  Bell, BellOff, Image as ImageIcon, FileText, Play, Loader2, CircleDollarSign,
} from "lucide-react";
import TipModal from "./TipModal";
import { useDeviceContext } from "@/context/DeviceContext";
import { resolveMediaUrl } from "@/lib/media";
import VerifiedBadge from "./VerifiedBadge";
import MediaViewer from "./MediaViewer";

interface UserProfileModalProps {
  user: User;
  onClose: () => void;
  onMessage?: (user: User) => void;
  onAudioCall?: () => void;
  onVideoCall?: () => void;
  onAvatarClick?: (url: string) => void;
  onViewChannel?: (channel: any) => void;
  /** DM chat id with this user — enables shared media + mute. */
  chatId?: string | null;
  muted?: boolean;
  onMutedChange?: (muted: boolean) => void;
  onBlockedChange?: (blocked: boolean) => void;
}

type MediaTab = "media" | "docs";

function formatBytes(bytes: number | null | undefined) {
  if (bytes == null || isNaN(bytes)) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatLastSeen(dateStr?: string) {
  if (!dateStr) return "last seen recently";
  const diff = Date.now() - new Date(dateStr).getTime();
  if (diff < 60000) return "last seen just now";
  if (diff < 3600000) return `last seen ${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `last seen ${Math.floor(diff / 3600000)}h ago`;
  return `last seen ${new Date(dateStr).toLocaleDateString()}`;
}

export default function UserProfileModal({
  user, onClose, onMessage, onAudioCall, onVideoCall, onAvatarClick, onViewChannel,
  chatId = null, muted = false, onMutedChange, onBlockedChange,
}: UserProfileModalProps) {
  const { isMobile } = useDeviceContext();
  const { user: me, updateUser } = useAuth();
  const [media, setMedia] = useState<any[]>([]);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaTab, setMediaTab] = useState<MediaTab>("media");
  const [isMuted, setIsMuted] = useState(muted);
  const [muting, setMuting] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [personalChannel, setPersonalChannel] = useState<any>(null);
  const [loadingChannel, setLoadingChannel] = useState(false);
  const [followingBusy, setFollowingBusy] = useState(false);
  const [editingNickname, setEditingNickname] = useState(false);
  const [nickname, setNickname] = useState("");
  const [savingNickname, setSavingNickname] = useState(false);
  const [showTip, setShowTip] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const [avatarViewerOpen, setAvatarViewerOpen] = useState(false);
  // Shared-media lightbox (keeps Cloudinary media inside the app).
  const [sharedMediaViewer, setSharedMediaViewer] = useState<{ src: string; type: "image" | "video"; alt?: string } | null>(null);
  useEffect(() => { setAvatarBroken(false); }, [user.id, user.avatar]);

  const myBlockedIds = useMemo(() => {
    try { return JSON.parse((me as any)?.blockedUsers || "[]") as string[]; }
    catch { return [] as string[]; }
  }, [me]);

  const myNicknameForUser = useMemo(() => {
    try {
      const map = typeof me?.nicknames === "string" ? JSON.parse(me.nicknames || "{}") : ((me as any)?.nicknames || {});
      return (map?.[user.id] as string) || "";
    } catch { return ""; }
  }, [me, user.id]);

  useEffect(() => { setIsMuted(muted); }, [muted]);
  useEffect(() => { setBlocked(myBlockedIds.includes(user.id)); }, [myBlockedIds, user.id]);
  useEffect(() => { setNickname(myNicknameForUser); }, [myNicknameForUser]);

  useEffect(() => {
    if (!chatId) return;
    setMediaLoading(true);
    messagesApi.getMedia(chatId)
      .then((data: any) => setMedia(Array.isArray(data) ? data : []))
      .catch(() => setMedia([]))
      .finally(() => setMediaLoading(false));
  }, [chatId]);

  useEffect(() => {
    // Own profile shows YOUR channel; someone else's profile shows THEIR
    // channel with a live Follow/Unfollow action (web + APK parity).
    const isSelf = me?.id === user.id;
    setLoadingChannel(true);
    const load = isSelf
      ? channelApi.myPersonal()
      : channelApi.userPersonal(user.id);
    load.then((ch: any) => { setPersonalChannel(ch); }).catch(() => setPersonalChannel(null))
      .finally(() => setLoadingChannel(false));
  }, [user.id, me?.id]);

  const handleFollowToggle = async () => {
    if (!personalChannel || followingBusy) return;
    setFollowingBusy(true);
    try {
      if (personalChannel.isFollowing) {
        await channelApi.unfollow(personalChannel.id);
        setPersonalChannel({ ...personalChannel, isFollowing: false, _count: { ...personalChannel._count, followers: Math.max(0, (personalChannel._count?.followers || 1) - 1) } });
      } else {
        await channelApi.follow(personalChannel.id);
        setPersonalChannel({ ...personalChannel, isFollowing: true, _count: { ...personalChannel._count, followers: (personalChannel._count?.followers || 0) + 1 } });
      }
    } catch {}
    setFollowingBusy(false);
  };

  const mediaItems = useMemo(
    () => media.filter((m) => m?.type === "image" || m?.type === "video"),
    [media]
  );
  const docItems = useMemo(
    () => media.filter((m) => m?.type === "file" || m?.type === "audio"),
    [media]
  );

  const handleMuteToggle = async () => {
    if (!chatId || muting) return;
    setError(null);
    setMuting(true);
    try {
      await chatsApi.mute(chatId, !isMuted);
      setIsMuted(!isMuted);
      onMutedChange?.(!isMuted);
    } catch {
      setError("Could not change mute setting. Try again.");
    } finally {
      setMuting(false);
    }
  };

  const handleBlockToggle = async () => {
    if (blocking) return;
    setError(null);
    setBlocking(true);
    try {
      const next = blocked ? myBlockedIds.filter((id) => id !== user.id) : [...myBlockedIds, user.id];
      const updated: any = await authApi.updateProfile({ blockedUsers: JSON.stringify(next) });
      if (updated && me) updateUser({ ...me, blockedUsers: JSON.stringify(next) });
      setBlocked(!blocked);
      onBlockedChange?.(!blocked);
    } catch {
      setError("Could not update block list. Try again.");
    } finally {
      setBlocking(false);
    }
  };

  const handleSaveNickname = async () => {
    setError(null);
    setSavingNickname(true);
    try {
      await chatExtrasApi.setNickname(user.id, nickname.trim() === "" ? null : nickname.trim());
      const updated = await authApi.me().catch(() => null);
      if (updated && me) updateUser(updated);
      setEditingNickname(false);
    } catch {
      setError("Could not save nickname. Try again.");
    } finally {
      setSavingNickname(false);
    }
  };

  const displayName = myNicknameForUser || user.username;

  // Mobile: WhatsApp-style full-screen contact-info page (back arrow up top,
  // big avatar, stacked info rows). Desktop keeps the centered dialog card.
  return (
    <div
      className={isMobile ? "fixed inset-0 z-50 bg-gray-950 overflow-hidden" : "fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"}
      onClick={isMobile ? undefined : onClose}
    >
      <div
        className={isMobile
          ? "w-full h-full overflow-y-auto overscroll-contain bg-gray-950 flex flex-col animate-slide-in-right"
          : "bg-gray-900 rounded-2xl w-96 max-h-[90vh] overflow-hidden border border-gray-800 shadow-2xl flex flex-col transition-all duration-300 ease-out"}
        onClick={isMobile ? undefined : (e) => e.stopPropagation()}
        role="dialog"
        aria-label={`Profile of ${displayName}`}
      >
        {isMobile ? (
          <div className="safe-area-top sticky top-0 z-10 bg-gray-950/90 backdrop-blur-xl border-b border-white/[0.06] flex-shrink-0">
            <div className="flex items-center gap-2 px-2 py-2">
              <button
                onClick={onClose}
                aria-label="Back"
                className="w-9 h-9 rounded-full flex items-center justify-center text-white active:scale-95 transition-transform"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <span className="text-white font-semibold text-[17px]">Contact info</span>
            </div>
          </div>
        ) : null}
        {!isMobile && (
          <div className="relative h-16 bg-gradient-to-br from-green-600 to-emerald-700 flex-shrink-0">
            <button
              onClick={onClose}
              aria-label="Close profile"
              className="absolute top-3 right-3 p-1.5 bg-black/30 rounded-full text-white hover:bg-black/50 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className={`${isMobile ? "px-4 pb-8 pt-4" : "px-4 pb-4 pt-4"} ${isMobile ? "" : "overflow-y-auto flex-1"}`}>
          <button
            type="button"
            onClick={() => {
              if (!user.avatar || avatarBroken) return;
              if (onAvatarClick) onAvatarClick(resolveMediaUrl(user.avatar));
              else setAvatarViewerOpen(true);
            }}
            disabled={!user.avatar || avatarBroken}
            aria-label="View profile picture"
            className={`${isMobile ? "w-36 h-36 text-5xl border-[6px]" : "w-24 h-24 text-3xl border-4"} rounded-full bg-green-600 border-gray-900 flex items-center justify-center font-bold text-white overflow-hidden mx-auto shadow-xl disabled:cursor-default`}
          >
            {user.avatar && !avatarBroken ? (
              <img src={resolveMediaUrl(user.avatar)} alt="" onError={() => setAvatarBroken(true)} className="w-full h-full object-cover" />
            ) : (
              displayName.charAt(0).toUpperCase()
            )}
          </button>

          <div className="text-center mt-3">
            <h2 className="text-white font-bold text-lg inline-flex items-center gap-1.5 justify-center">
              {displayName}
              {(user as any)?.isVerified && <VerifiedBadge size={17} />}
            </h2>
            {myNicknameForUser && (
              <p className="text-gray-500 text-xs">@{user.username}</p>
            )}
            <div className="flex items-center justify-center gap-1.5 mt-1">
              <div className={`w-2 h-2 rounded-full ${user.online ? "bg-emerald-500 animate-pulse" : "bg-gray-600"}`} />
              <span className="text-gray-400 text-xs">{user.online ? "Online" : formatLastSeen(user.lastSeen)}</span>
            </div>
            {(user as any).customStatus && (
              <p className="text-violet-400 text-xs mt-2 italic px-2 py-1 rounded-full bg-violet-500/10 inline-block mx-auto">
                &ldquo;{(user as any).customStatus}&rdquo;
              </p>
            )}
          </div>

          {error && (
            <div className="mt-3 px-3 py-2 bg-red-900/30 border border-red-700/50 rounded-lg text-red-400 text-xs flex items-center justify-between gap-2">
              <span>{error}</span>
              <button onClick={() => setError(null)} aria-label="Dismiss error" className="hover:text-red-300">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {user.phone && (
            <div className="mt-4 px-4 py-2.5 bg-gray-800/50 rounded-lg">
              <span className="text-gray-500 text-xs block">Phone</span>
              <span className="text-white text-sm">{user.phone}</span>
            </div>
          )}

          <div className="mt-3 px-4 py-2.5 bg-gray-800/50 rounded-lg">
            <span className="text-gray-500 text-xs block">About</span>
            <span className="text-white text-sm">{(user as any).about || "Available"}</span>
          </div>

          <div className="mt-3 px-4 py-2.5 bg-gray-800/50 rounded-lg">
            <div className="flex items-center justify-between">
              <div className="min-w-0">
                <span className="text-gray-500 text-xs block">Nickname</span>
                {editingNickname ? (
                  <div className="flex items-center gap-2 mt-1">
                    <input
                      value={nickname}
                      onChange={(e) => setNickname(e.target.value)}
                      placeholder={user.username}
                      maxLength={32}
                      autoFocus
                      className="flex-1 min-w-0 bg-gray-900 border border-gray-700 rounded-lg px-2 py-1.5 text-white text-sm focus:outline-none focus:border-green-500"
                    />
                    <button onClick={handleSaveNickname} disabled={savingNickname} aria-label="Save nickname" className="p-1.5 rounded-lg bg-green-600 text-white hover:bg-green-500 disabled:opacity-50">
                      {savingNickname ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                    </button>
                    <button onClick={() => { setEditingNickname(false); setNickname(myNicknameForUser); }} aria-label="Cancel nickname edit" className="p-1.5 rounded-lg bg-gray-700 text-white hover:bg-gray-600">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <span className="text-white text-sm">{myNicknameForUser || "Not set"}</span>
                )}
              </div>
              {!editingNickname && (
                <button onClick={() => setEditingNickname(true)} aria-label="Edit nickname" className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-gray-700">
                  <Pencil className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="mt-6">
            <div className="flex items-center justify-between mb-2 px-1">
              <h3 className="text-gray-500 text-[10px] uppercase font-bold tracking-wider">Shared Media</h3>
              <div className="flex gap-1 text-[11px]">
                <button onClick={() => setMediaTab("media")} className={`px-2 py-0.5 rounded-full transition-colors ${mediaTab === "media" ? "bg-white text-black font-medium" : "text-gray-400 hover:text-white"}`}>
                  Media ({mediaItems.length})
                </button>
                <button onClick={() => setMediaTab("docs")} className={`px-2 py-0.5 rounded-full transition-colors ${mediaTab === "docs" ? "bg-white text-black font-medium" : "text-gray-400 hover:text-white"}`}>
                  Docs ({docItems.length})
                </button>
              </div>
            </div>
            {!chatId ? (
              <p className="text-center text-gray-600 text-xs py-3 px-2">Open the chat with {displayName} to load shared media.</p>
            ) : mediaLoading ? (
              <div className="grid grid-cols-3 gap-2">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="aspect-square bg-gray-800 rounded-lg animate-pulse" />
                ))}
              </div>
            ) : mediaTab === "media" ? (
              mediaItems.length === 0 ? (
                <p className="text-center text-gray-600 text-xs py-3">No photos or videos yet</p>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {mediaItems.slice(0, 9).map((m: any) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        setSharedMediaViewer({
                          src: resolveMediaUrl(m.fileUrl),
                          type: m.type === "image" ? "image" : "video",
                          alt: m.fileName || "Shared media",
                        })
                      }
                      className="aspect-square bg-gray-800 rounded-lg border border-white/5 overflow-hidden group relative block"
                    >
                      {m.type === "image" ? (
                        <img src={resolveMediaUrl(m.fileUrl)} alt={m.fileName || "Shared photo"} loading="lazy" className="w-full h-full object-cover" />
                      ) : (
                        <span className="w-full h-full flex items-center justify-center bg-gray-800">
                          <Play className="w-6 h-6 text-white/60" fill="currentColor" />
                        </span>
                      )}
                      <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <Eye className="w-4 h-4 text-white" />
                      </span>
                    </button>
                  ))}
                </div>
              )
            ) : docItems.length === 0 ? (
              <p className="text-center text-gray-600 text-xs py-3">No documents yet</p>
            ) : (
              <div className="space-y-1.5">
                {docItems.slice(0, 6).map((m: any) => (
                  <a key={m.id} href={resolveMediaUrl(m.fileUrl)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5 px-3 py-2 bg-gray-800/50 rounded-lg hover:bg-gray-800 transition-colors">
                    {m.type === "audio" ? <Play className="w-4 h-4 text-amber-400 flex-shrink-0" /> : <FileText className="w-4 h-4 text-blue-400 flex-shrink-0" />}
                    <span className="min-w-0 flex-1">
                      <span className="block text-white text-xs truncate">{m.fileName || (m.type === "audio" ? "Voice note" : "Document")}</span>
                      {m.fileSize != null && <span className="block text-gray-500 text-[11px]">{formatBytes(m.fileSize)}</span>}
                    </span>
                  </a>
                ))}
              </div>
            )}
            {media.length === 0 && chatId && !mediaLoading && (
              <p className="col-span-3 text-center text-gray-600 text-xs py-1 flex items-center justify-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5" /> Nothing shared yet
              </p>
            )}
          </div>

          <div className="mt-3 px-4 py-2.5 bg-gray-800/50 rounded-lg">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <Hash className="w-4 h-4 text-purple-400 flex-shrink-0" />
                <span className="text-gray-400 text-xs truncate">
                  {me?.id === user.id ? "Your channel" : `${personalChannel?.name || "Their channel"}`}
                  {personalChannel?._count?.followers != null && (
                    <span className="text-gray-600"> · {personalChannel._count.followers} follower{personalChannel._count.followers === 1 ? "" : "s"}</span>
                  )}
                </span>
              </div>
              {loadingChannel ? (
                <Loader2 className="w-4 h-4 text-purple-500 animate-spin flex-shrink-0" />
              ) : personalChannel ? (
                <div className="flex items-center gap-2 flex-shrink-0">
                  {me?.id !== user.id && (
                    <button
                      onClick={handleFollowToggle}
                      disabled={followingBusy}
                      className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors disabled:opacity-50 ${
                        personalChannel.isFollowing
                          ? "bg-gray-700 text-gray-300 hover:bg-gray-600"
                          : "bg-purple-600 text-white hover:bg-purple-500"
                      }`}
                    >
                      {followingBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : personalChannel.isFollowing ? "Following" : "Follow"}
                    </button>
                  )}
                  <button onClick={() => { onViewChannel?.(personalChannel); onClose(); }}
                    className="text-purple-400 text-xs font-medium hover:text-purple-300 transition-colors">
                    View
                  </button>
                </div>
              ) : (
                <span className="text-gray-600 text-xs">No channel</span>
              )}
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              {onMessage && (
                <button
                  onClick={() => { onMessage(user); onClose(); }}
                  className="py-2.5 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-500 transition-colors flex items-center justify-center gap-2"
                >
                  <Send className="w-4 h-4" />
                  Message
                </button>
              )}
              {onAudioCall && (
                <button
                  onClick={() => { onAudioCall(); onClose(); }}
                  className="py-2.5 bg-gray-700 text-white rounded-lg text-sm font-medium hover:bg-gray-600 transition-colors flex items-center justify-center gap-2"
                >
                  <Phone className="w-4 h-4" />
                  Audio
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {onVideoCall && (
                <button
                  onClick={() => { onVideoCall(); onClose(); }}
                  className="py-2.5 bg-gray-700 text-white rounded-lg text-sm font-medium hover:bg-gray-600 transition-colors flex items-center justify-center gap-2"
                >
                  <Video className="w-4 h-4" />
                  Video
                </button>
              )}
              {chatId ? (
                <button
                  onClick={handleMuteToggle}
                  disabled={muting}
                  className={`py-2.5 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-50 ${isMuted ? "bg-amber-500/15 text-amber-400 border border-amber-500/20" : "bg-gray-700 text-white hover:bg-gray-600"}`}
                >
                  {muting ? <Loader2 className="w-4 h-4 animate-spin" /> : isMuted ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
                  {isMuted ? "Unmute" : "Mute"}
                </button>
              ) : (
                <button
                  onClick={handleBlockToggle}
                  disabled={blocking}
                  className={`py-2.5 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-50 ${blocked ? "bg-red-600/20 text-red-400" : "bg-gray-700 text-red-400 hover:bg-gray-600"}`}
                >
                  {blocking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Ban className="w-4 h-4" />}
                  {blocked ? "Unblock" : "Block"}
                </button>
              )}
            </div>
            <button
              onClick={() => setShowTip(true)}
              className="w-full py-2.5 rounded-lg bg-accent-gold/10 border border-accent-gold/25 text-accent-gold text-sm font-medium hover:bg-accent-gold/20 transition-colors flex items-center justify-center gap-2"
            >
              <CircleDollarSign className="w-4 h-4" />
              Send tip
            </button>
            {chatId && (
              <button
                onClick={handleBlockToggle}
                disabled={blocking}
                className={`w-full py-2.5 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-50 ${blocked ? "bg-red-600/20 text-red-400" : "bg-gray-800 text-red-400 hover:bg-red-500/10"}`}
              >
                {blocking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Ban className="w-4 h-4" />}
                {blocked ? `Unblock ${displayName}` : `Block ${displayName}`}
              </button>
            )}
            {showTip && (
              <TipModal recipientId={user.id} recipientName={displayName} onClose={() => setShowTip(false)} />
            )}
          </div>
        </div>
      </div>
      {avatarViewerOpen && user.avatar && !onAvatarClick && (
        <MediaViewer
          src={resolveMediaUrl(user.avatar)}
          type="image"
          alt={`${displayName}'s profile picture`}
          onClose={() => setAvatarViewerOpen(false)}
        />
      )}
      {sharedMediaViewer && (
        <MediaViewer
          src={sharedMediaViewer.src}
          type={sharedMediaViewer.type}
          alt={sharedMediaViewer.alt}
          onClose={() => setSharedMediaViewer(null)}
        />
      )}
    </div>
  );
}
