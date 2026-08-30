"use client";

import { useState, useEffect } from "react";
import { Chat } from "@/lib/types";
import { chatsApi, messagesApi } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

interface ForwardModalProps {
  messageId: string;
  onClose: () => void;
}

export default function ForwardModal({ messageId, onClose }: ForwardModalProps) {
  const { user } = useAuth();
  const [chats, setChats] = useState<Chat[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [forwarding, setForwarding] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    chatsApi.list().then(setChats).catch(() => {});
  }, []);

  const filtered = chats.filter((c) =>
    c.name?.toLowerCase().includes(search.toLowerCase()) ||
    c.members.some((m) => m.id !== user?.id && m.username.toLowerCase().includes(search.toLowerCase()))
  );

  const toggleChat = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const handleForward = async () => {
    if (selectedIds.size === 0) return;
    setForwarding(true);
    try {
      await messagesApi.forward(messageId, Array.from(selectedIds));
      setMsg(`Forwarded to ${selectedIds.size} chat${selectedIds.size > 1 ? "s" : ""}`);
      setTimeout(onClose, 1000);
    } catch (err: any) {
      setMsg(err.message);
      setForwarding(false);
    }
  };

  const getChatName = (chat: Chat) => {
    if (chat.name) return chat.name;
    const other = chat.members.find((m) => m.id !== user?.id);
    return other?.username || "Unknown";
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-gray-900 rounded-xl w-full max-w-sm shadow-2xl border border-gray-800" onClick={(e) => e.stopPropagation()}>
        <div className="p-4 border-b border-gray-800 flex items-center justify-between">
          <h3 className="text-white font-medium">Forward to</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-white">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <div className="p-3">
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search chats..."
            className="w-full px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 text-sm focus:outline-none focus:border-green-500" />
        </div>

        {msg && <div className="px-3 pb-2 text-xs text-center text-green-400">{msg}</div>}

        <div className="max-h-64 overflow-y-auto">
          {filtered.map((chat) => (
            <button key={chat.id} onClick={() => toggleChat(chat.id)}
              className={`w-full px-4 py-3 flex items-center gap-3 transition-colors ${selectedIds.has(chat.id) ? "bg-green-600/10" : "hover:bg-gray-800"}`}>
              <div className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 ${selectedIds.has(chat.id) ? "bg-green-600 border-green-600" : "border-gray-600"}`}>
                {selectedIds.has(chat.id) && <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>}
              </div>
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white ${chat.isGroup ? "bg-green-700" : "bg-green-600"}`}>
                {getChatName(chat).charAt(0).toUpperCase()}
              </div>
              <span className="text-white text-sm truncate">{getChatName(chat)}</span>
            </button>
          ))}
        </div>

        <div className="p-3 border-t border-gray-800">
          <button onClick={handleForward} disabled={selectedIds.size === 0 || forwarding}
            className="w-full py-2.5 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-500 disabled:opacity-40 transition-colors">
            {forwarding ? "Forwarding..." : `Forward to ${selectedIds.size || ""} chat${selectedIds.size !== 1 ? "s" : ""}`}
          </button>
        </div>
      </div>
    </div>
  );
}
