"use client";

import { useRef, useState, useEffect } from "react";
import { Channel, ChannelMessage } from "@/lib/types";
import { channelApi } from "@/lib/api";
import { resolveMediaUrl } from "@/lib/media";
import { markChannelSeen } from "@/lib/badges";
import { useAuth } from "@/hooks/useAuth";
import MediaViewer from "./MediaViewer";
import { ArrowLeft, ImagePlus, Loader2, Pencil, Send, Smile, Trash2, X } from "lucide-react";

interface ChannelViewProps {
  channel: Channel;
  onBack: () => void;
}

const EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

function isImageMessage(m: ChannelMessage) {
  if (m.type === "image") return true;
  return /\.(jpe?g|png|gif|webp|heic|heif)$/i.test(m.fileUrl || "");
}

function isVideoMessage(m: ChannelMessage) {
  if (m.type === "video") return true;
  return /\.(mp4|webm|mov)$/i.test(m.fileUrl || "");
}

function isAudioMessage(m: ChannelMessage) {
  if (m.type === "audio" || m.type === "voice") return true;
  return /\.(mp3|ogg|wav|m4a|aac)$/i.test(m.fileUrl || "");
}

export default function ChannelView({ channel, onBack }: ChannelViewProps) {
  const { user } = useAuth();
  const [detail, setDetail] = useState<any>(null);
  const [messages, setMessages] = useState<ChannelMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [postText, setPostText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState("");
  const [pickerMsgId, setPickerMsgId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Owner tools: rename, re-describe, new profile pic, delete channel.
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editAvatar, setEditAvatar] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  // In-app media lightbox: channel photos must never hand a Cloudinary URL
  // to the Android system browser.
  const [mediaViewer, setMediaViewer] = useState<{ src: string; type: "image" | "video"; alt?: string } | null>(null);
  const editPreviewUrl = editAvatar ? URL.createObjectURL(editAvatar) : null;

  const showMsg = (text: string) => {
    setMsg(text);
    window.setTimeout(() => setMsg(""), 3000);
  };

  const isCreator = detail?.creatorId === user?.id;

  useEffect(() => {
    void loadChannel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel.id]);

  const loadChannel = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [ch, msgs] = await Promise.all([
        channelApi.get(channel.id),
        channelApi.getMessages(channel.id),
      ]);
      setDetail(ch);
      setMessages(Array.isArray(msgs) ? msgs : []);
      // Seeing a channel's posts marks it read for the dock badge.
      if (user?.id && ch?.id) {
        markChannelSeen(user.id, ch.id, ch?._count?.messages ?? msgs.length);
      }
    } catch (err: any) {
      setLoadError(err?.message || "Could not load this channel.");
    } finally {
      setLoading(false);
    }
  };

  const handlePost = async () => {
    if (sending) return;
    if (!postText.trim() && !file) return;
    setSending(true);
    try {
      let posted: ChannelMessage;
      if (file) {
        const fd = new FormData();
        if (postText.trim()) fd.append("text", postText.trim());
        fd.append("file", file);
        posted = await channelApi.postMessage(channel.id, fd);
      } else {
        posted = await channelApi.postMessage(channel.id, { text: postText.trim() });
      }
      setMessages((prev) => [posted, ...prev]);
      setPostText("");
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setDetail((prev: any) =>
        prev?._count
          ? { ...prev, _count: { ...prev._count, messages: (prev._count.messages || 0) + 1 } }
          : prev
      );
    } catch (err: any) {
      showMsg(err?.message || "Could not post to channel");
    } finally {
      setSending(false);
    }
  };

  const handleReact = async (messageId: string, emoji: string) => {
    try {
      const updated = await channelApi.react(channel.id, messageId, emoji);
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, reactions: updated.reactions } : m))
      );
      setPickerMsgId(null);
    } catch (err: any) {
      showMsg(err?.message || "Could not react");
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    if (typeof window !== "undefined" && !window.confirm("Delete this channel post?")) return;
    try {
      await channelApi.deleteMessage(channel.id, messageId);
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
      setDetail((prev: any) =>
        prev?._count
          ? { ...prev, _count: { ...prev._count, messages: Math.max(0, (prev._count.messages || 1) - 1) } }
          : prev
      );
    } catch (err: any) {
      showMsg(err?.message || "Could not delete post");
    }
  };

  /* ---------- owner actions: edit profile / name / description ---------- */

  const startEditing = () => {
    setEditName(detail?.name || channel.name || "");
    setEditDesc(detail?.description || "");
    setEditAvatar(null);
    setEditing(true);
  };

  const saveEdits = async () => {
    if (saving) return;
    const name = editName.trim();
    if (!name) {
      showMsg("Channel name can't be empty");
      return;
    }
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("name", name);
      fd.append("description", editDesc.trim());
      if (editAvatar) fd.append("avatar", editAvatar);
      const updated = await channelApi.update(channel.id, fd);
      setDetail((prev: any) => ({ ...prev, ...updated }));
      setEditing(false);
      showMsg("Channel updated");
    } catch (err: any) {
      showMsg(err?.message || "Could not update channel");
    }
    setSaving(false);
  };

  const deleteChannel = async () => {
    if (typeof window !== "undefined" && !window.confirm("Delete this channel permanently? This can't be undone.")) return;
    try {
      await channelApi.delete(channel.id);
      onBack();
    } catch (err: any) {
      showMsg(err?.message || "Could not delete channel");
    }
  };

  const parseReactions = (r: string | null): Record<string, string[]> => {
    if (!r) return {};
    try {
      return JSON.parse(r);
    } catch {
      return {};
    }
  };

  const reactionCounts = (
    reactions: Record<string, string[]>
  ): { emoji: string; count: number }[] => {
    const counts: Record<string, number> = {};
    Object.values(reactions).forEach((emojis) =>
      emojis.forEach((e) => {
        counts[e] = (counts[e] || 0) + 1;
      })
    );
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([emoji, count]) => ({ emoji, count }));
  };

  return (
    <div className="flex-1 h-full min-h-0 bg-[#050508] flex flex-col">
      <div className="p-3 border-b border-white/[0.06] flex items-center gap-3 flex-shrink-0">
        <button
          onClick={onBack}
          aria-label="Back to channels"
          className="w-9 h-9 rounded-full bg-white/[0.05] border border-white/[0.08] text-white/70 hover:text-white flex items-center justify-center active:scale-95 transition-all flex-shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="relative flex-shrink-0">
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center text-sm font-bold text-white overflow-hidden">
            {editPreviewUrl ? (
              <img src={editPreviewUrl} alt="" className="w-full h-full object-cover" />
            ) : detail?.avatar ? (
              <img src={resolveMediaUrl(detail.avatar)} alt="" className="w-full h-full object-cover" />
            ) : (
              detail?.name?.charAt(0)?.toUpperCase() || channel.name.charAt(0).toUpperCase() || "C"
            )}
          </div>
          {isCreator && editing && (
            <>
              <button
                onClick={() => avatarInputRef.current?.click()}
                aria-label="Change channel picture"
                className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-violet-600 text-white flex items-center justify-center border-2 border-[#050508] active:scale-90 transition-transform"
              >
                <ImagePlus className="w-3 h-3" />
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setEditAvatar(e.target.files?.[0] || null)}
              />
            </>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="text-white font-semibold text-sm truncate">
            {detail?.name || channel.name}
          </h2>
          <p className="text-white/40 text-xs">
            {detail?._count?.followers || 0} followers
            {detail?._count?.messages ? ` • ${detail._count.messages} posts` : ""}
          </p>
        </div>
        {isCreator && !editing && (
          <button
            onClick={startEditing}
            aria-label="Edit channel"
            className="w-9 h-9 rounded-full bg-white/[0.05] border border-white/[0.08] text-white/70 hover:text-white flex items-center justify-center active:scale-95 transition-all flex-shrink-0"
          >
            <Pencil className="w-4 h-4" />
          </button>
        )}
        {isCreator && editing && (
          <button
            onClick={() => setEditing(false)}
            aria-label="Cancel editing channel"
            className="w-9 h-9 rounded-full bg-white/[0.05] border border-white/[0.08] text-white/70 hover:text-white flex items-center justify-center active:scale-95 transition-all flex-shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
        {!isCreator && (
          <span className="px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/[0.08] text-white/60 text-[10px] font-semibold uppercase tracking-wider flex-shrink-0">
            Channel
          </span>
        )}
      </div>

      {isCreator && editing && (
        <div className="p-3 border-b border-white/[0.06] space-y-2.5 flex-shrink-0">
          <input
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            maxLength={60}
            placeholder="Channel name"
            className="w-full px-3 py-2 rounded-lg bg-white/[0.05] border border-white/[0.08] text-white text-sm outline-none focus:border-violet-400/50"
          />
          <textarea
            value={editDesc}
            onChange={(e) => setEditDesc(e.target.value)}
            maxLength={280}
            rows={2}
            placeholder="Description (what is this channel about?)"
            className="w-full px-3 py-2 rounded-lg bg-white/[0.05] border border-white/[0.08] text-white text-sm outline-none resize-none focus:border-violet-400/50"
          />
          <div className="flex items-center justify-between gap-2">
            <button
              onClick={deleteChannel}
              className="px-3 py-2 rounded-lg text-red-400 text-xs font-medium hover:bg-red-500/10 active:scale-95 transition-all"
            >
              <Trash2 className="w-3.5 h-3.5 inline mr-1" />
              Delete channel
            </button>
            <button
              onClick={() => void saveEdits()}
              disabled={saving}
              className="px-4 py-2 rounded-full bg-violet-600 text-white text-xs font-semibold hover:bg-violet-500 disabled:opacity-50 active:scale-95 transition-all flex items-center gap-1.5"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save changes
            </button>
          </div>
        </div>
      )}

      {msg && (
        <div className="px-3 py-2 bg-emerald-500/10 border-b border-emerald-500/20 text-emerald-400 text-xs text-center">
          {msg}
        </div>
      )}

      {loading ? (
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="w-6 h-6 text-violet-400 animate-spin" />
        </div>
      ) : loadError ? (
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center gap-3">
          <p className="text-white/70 text-sm">{loadError}</p>
          <button
            onClick={() => void loadChannel()}
            className="px-4 py-2 rounded-full bg-white text-black text-xs font-semibold active:scale-95 transition-transform"
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 w-full max-w-2xl mx-auto">
          {detail?.description && (
            <div className="text-center text-white/40 text-xs pb-3 border-b border-white/[0.06]">
              {detail.description}
            </div>
          )}
          {messages.length === 0 && (
            <div className="text-center py-10">
              <p className="text-white/60 text-sm font-medium">No posts yet</p>
              <p className="text-white/30 text-xs mt-1">
                {isCreator ? "Share the first update with your followers." : "Posts from the creator will appear here."}
              </p>
            </div>
          )}
          {messages.map((m) => {
            const parsedReactions = parseReactions(m.reactions);
            const counts = reactionCounts(parsedReactions);
            const userReacted = parsedReactions[user?.id!] || [];
            const pickerOpen = pickerMsgId === m.id;
            return (
              <article
                key={m.id}
                className="group relative bg-white/[0.035] border border-white/[0.06] rounded-2xl p-3"
              >
                {m.text && (
                  <p className="text-white text-sm whitespace-pre-wrap break-words">{m.text}</p>
                )}
                {m.fileUrl && isImageMessage(m) && (
                  <button
                    type="button"
                    onClick={() =>
                      setMediaViewer({
                        src: resolveMediaUrl(m.fileUrl),
                        type: "image",
                        alt: m.fileName || "Channel attachment",
                      })
                    }
                    className="block mt-2 w-full text-left"
                    aria-label={`Open image ${m.fileName || ""}`}
                  >
                    <img
                      src={resolveMediaUrl(m.fileUrl)}
                      alt={m.fileName || "Channel attachment"}
                      className="w-full max-h-80 object-cover rounded-xl border border-white/10"
                    />
                  </button>
                )}
                {m.fileUrl && isVideoMessage(m) && (
                  <video
                    src={resolveMediaUrl(m.fileUrl)}
                    controls
                    playsInline
                    className="w-full max-h-80 rounded-xl border border-white/10 mt-2 bg-black"
                  />
                )}
                {m.fileUrl && isAudioMessage(m) && (
                  <audio
                    src={resolveMediaUrl(m.fileUrl)}
                    controls
                    className="w-full mt-2"
                  />
                )}
                {m.fileUrl && !isImageMessage(m) && !isVideoMessage(m) && !isAudioMessage(m) && (
                  <a
                    href={resolveMediaUrl(m.fileUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 mt-2 text-violet-300 text-sm underline break-all"
                  >
                    {m.fileName || "File"}
                  </a>
                )}

                <div className="flex items-center gap-1.5 mt-2.5 flex-wrap">
                  <span className="text-white/30 text-[10px]">
                    {new Date(m.createdAt).toLocaleString()}
                  </span>
                  {counts.map(({ emoji, count }) => (
                    <button
                      key={emoji}
                      onClick={() => void handleReact(m.id, emoji)}
                      aria-label={`React ${emoji}, ${count} reaction${count === 1 ? "" : "s"}`}
                      className={`px-2 py-0.5 rounded-full text-[11px] flex items-center gap-0.5 border active:scale-95 transition-all ${
                        userReacted.includes(emoji)
                          ? "bg-violet-500/20 border-violet-400/30 text-violet-200"
                          : "bg-white/[0.05] border-white/[0.08] text-white/60"
                      }`}
                    >
                      {emoji} {count}
                    </button>
                  ))}
                  <button
                    onClick={() => setPickerMsgId(pickerOpen ? null : m.id)}
                    aria-label={pickerOpen ? "Close reactions" : "Add reaction"}
                    className="w-6 h-6 rounded-full bg-white/[0.05] border border-white/[0.08] text-white/50 flex items-center justify-center active:scale-95 transition-all"
                  >
                    <Smile className="w-3.5 h-3.5" />
                  </button>
                  {pickerOpen && (
                    <div className="flex items-center gap-1 bg-white/[0.07] border border-white/10 rounded-full px-2 py-1">
                      {EMOJIS.map((e) => (
                        <button
                          key={e}
                          onClick={() => void handleReact(m.id, e)}
                          aria-label={`React with ${e}`}
                          className="text-base hover:scale-125 active:scale-110 transition-transform"
                        >
                          {e}
                        </button>
                      ))}
                    </div>
                  )}
                  {isCreator && (
                    <button
                      onClick={() => void handleDeleteMessage(m.id)}
                      aria-label="Delete post"
                      className="ml-auto text-white/30 hover:text-rose-300 active:scale-95 transition-all opacity-100 md:opacity-0 md:group-hover:opacity-100 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {isCreator ? (
        <div className="p-3 border-t border-white/[0.06] bg-[#050508] flex-shrink-0">
          {file && (
            <div className="flex items-center gap-2 mb-2 px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/[0.08] text-xs text-white/70">
              <span className="truncate flex-1">{file.name}</span>
              <button
                onClick={() => {
                  setFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                aria-label="Remove attachment"
                className="text-white/50 hover:text-white flex-shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <div className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              accept="image/*,video/*,audio/*,application/pdf,application/zip,text/plain"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach file"
              className="w-10 h-10 rounded-full bg-white/[0.06] border border-white/[0.08] text-white/60 flex items-center justify-center active:scale-95 transition-all flex-shrink-0"
            >
              <ImagePlus className="w-4 h-4" />
            </button>
            <input
              type="text"
              value={postText}
              onChange={(e) => setPostText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handlePost();
              }}
              placeholder="Post to channel…"
              aria-label="Post to channel"
              className="flex-1 px-4 py-2.5 bg-white/[0.06] text-white rounded-2xl border border-white/[0.08] text-sm placeholder:text-white/30 focus:outline-none focus:border-white/20"
            />
            <button
              onClick={() => void handlePost()}
              disabled={(!postText.trim() && !file) || sending}
              aria-label="Send post"
              className="w-10 h-10 rounded-full bg-violet-600 text-white flex items-center justify-center active:scale-95 transition-all disabled:opacity-40 flex-shrink-0"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </div>
        </div>
      ) : (
        <div className="px-3 py-3 border-t border-white/[0.06] text-center text-white/30 text-[11px] flex-shrink-0">
          Only the channel owner can post. You can react to every post.
        </div>
      )}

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
