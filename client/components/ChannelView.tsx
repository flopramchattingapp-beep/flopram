"use client";

import { useState, useEffect } from "react";
import { Channel, ChannelMessage } from "@/lib/types";
import { channelApi } from "@/lib/api";
import { resolveMediaUrl } from "@/lib/media";
import { useAuth } from "@/hooks/useAuth";

interface ChannelViewProps {
  channel: Channel;
  onBack: () => void;
}

const EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

export default function ChannelView({ channel, onBack }: ChannelViewProps) {
  const { user } = useAuth();
  const [detail, setDetail] = useState<any>(null);
  const [messages, setMessages] = useState<ChannelMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [postText, setPostText] = useState("");
  const [msg, setMsg] = useState("");
  const [hoveredMsgId, setHoveredMsgId] = useState<string | null>(null);

  const showMsg = (text: string) => { setMsg(text); setTimeout(() => setMsg(""), 3000); };

  const isCreator = detail?.creatorId === user?.id;

  useEffect(() => { loadChannel(); }, [channel.id]);

  const loadChannel = async () => {
    setLoading(true);
    try {
      const [ch, msgs] = await Promise.all([channelApi.get(channel.id), channelApi.getMessages(channel.id)]);
      setDetail(ch);
      setMessages(msgs);
    } catch {}
    setLoading(false);
  };

  const handlePost = async () => {
    if (!postText.trim()) return;
    try {
      const m = await channelApi.postMessage(channel.id, { text: postText.trim() });
      setMessages((prev) => [m, ...prev]);
      setPostText("");
    } catch (err: any) {
      showMsg(err.message);
    }
  };

  const handleReact = async (messageId: string, emoji: string) => {
    try {
      const updated = await channelApi.react(channel.id, messageId, emoji);
      setMessages((prev) => prev.map((m) => m.id === messageId ? { ...m, reactions: updated.reactions } : m));
    } catch {}
  };

  const handleDeleteMessage = async (messageId: string) => {
    try {
      await channelApi.deleteMessage(channel.id, messageId);
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    } catch {}
  };

  const parseReactions = (r: string | null): Record<string, string[]> => {
    if (!r) return {};
    try { return JSON.parse(r); } catch { return {}; }
  };

  const reactionCounts = (reactions: Record<string, string[]>): { emoji: string; count: number }[] => {
    const counts: Record<string, number> = {};
    Object.values(reactions).forEach((emojis) => emojis.forEach((e) => { counts[e] = (counts[e] || 0) + 1; }));
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([emoji, count]) => ({ emoji, count }));
  };

  return (
    <div className="flex-1 h-full bg-gray-950 flex flex-col">
      <div className="p-3 border-b border-gray-800 flex items-center gap-3">
        <button onClick={onBack} className="text-gray-400 hover:text-white">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <div className="w-9 h-9 rounded-full bg-purple-600 flex items-center justify-center text-sm font-bold text-white flex-shrink-0 overflow-hidden">
          {detail?.avatar ? <img src={resolveMediaUrl(detail.avatar)} alt="" className="w-full h-full object-cover" /> : detail?.name?.charAt(0)?.toUpperCase() || "C"}
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="text-white font-medium text-sm truncate">{detail?.name || channel.name}</h2>
          <p className="text-gray-500 text-xs">{detail?._count?.followers || 0} followers</p>
        </div>
      </div>

      {msg && <div className="px-3 py-2 bg-green-600/20 text-green-400 text-xs text-center">{msg}</div>}

      {loading ? (
        <div className="flex-1 flex items-center justify-center">
          <div className="animate-spin w-6 h-6 border-2 border-purple-500 border-t-transparent rounded-full" />
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {detail?.description && (
            <div className="text-center text-gray-500 text-xs pb-3 border-b border-gray-800">{detail.description}</div>
          )}
          {messages.length === 0 && (
            <div className="text-center text-gray-600 text-sm py-8">No messages yet</div>
          )}
          {messages.map((m) => {
            const parsedReactions = parseReactions(m.reactions);
            const counts = reactionCounts(parsedReactions);
            const userReacted = parsedReactions[user?.id!] || [];
            return (
              <div key={m.id} className="group relative bg-gray-900 rounded-lg p-3"
                onMouseEnter={() => setHoveredMsgId(m.id)}
                onMouseLeave={() => setHoveredMsgId(null)}>
                {m.text && <span className="text-white text-sm">{m.text}</span>}
                {m.fileUrl && (
                  <a href={resolveMediaUrl(m.fileUrl)} target="_blank" rel="noopener noreferrer" className="text-purple-400 text-sm underline break-all">
                    {m.fileName || "File"}
                  </a>
                )}
                <div className="flex items-center gap-2 mt-2 flex-wrap">
                  <span className="text-gray-600 text-[10px]">{new Date(m.createdAt).toLocaleString()}</span>
                  {counts.map(({ emoji, count }) => (
                    <button key={emoji} onClick={() => handleReact(m.id, emoji)}
                      className={`px-1.5 py-0.5 rounded-full text-[10px] flex items-center gap-0.5 ${
                        userReacted.includes(emoji) ? "bg-purple-600/30 text-purple-300" : "bg-gray-800 text-gray-400"
                      }`}>
                      {emoji} {count}
                    </button>
                  ))}
                  {hoveredMsgId === m.id && (
                    <div className="flex gap-1 bg-gray-800 rounded-full px-1.5 py-0.5">
                      {EMOJIS.map((e) => (
                        <button key={e} onClick={() => handleReact(m.id, e)}
                          className="text-xs hover:scale-125 transition-transform">{e}</button>
                      ))}
                    </div>
                  )}
                  {isCreator && (
                    <button onClick={() => handleDeleteMessage(m.id)}
                      className="ml-auto opacity-0 group-hover:opacity-100 text-red-400 text-[10px] hover:text-red-300">
                      Delete
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {isCreator && (
        <div className="p-3 border-t border-gray-800 flex gap-2">
          <input type="text" value={postText} onChange={(e) => setPostText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") handlePost(); }}
            placeholder="Post to channel..."
            className="flex-1 px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 text-sm focus:outline-none focus:border-purple-500" />
          <button onClick={handlePost} disabled={!postText.trim()}
            className="px-4 py-2 bg-purple-600 text-white rounded-lg text-sm font-medium hover:bg-purple-500 disabled:opacity-40">
            Post
          </button>
        </div>
      )}
    </div>
  );
}
