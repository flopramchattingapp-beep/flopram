"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { messagesApi } from "@/lib/api";
import { resolveMediaUrl } from "@/lib/media";
import { Chat } from "@/lib/types";

interface SearchResult {
  id: string;
  text: string | null;
  type: string;
  sender: { id: string; username: string; avatar: string | null };
  chatId: string;
  chatName: string;
  chatAvatar: string | null;
  createdAt: string;
}

interface GlobalSearchProps {
  onSelectChat: (chat: Chat) => void;
  chats: Chat[];
}

export default function GlobalSearch({ onSelectChat, chats }: GlobalSearchProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterSender, setFilterSender] = useState("");
  const [filterBlocked, setFilterBlocked] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const doSearch = useCallback(async () => {
    if (query.trim().length < 2 && !filterDateFrom && !filterDateTo && !filterType && !filterSender) {
      setResults([]); return;
    }
    setLoading(true);
    try {
      const filters: any = {};
      if (filterDateFrom) filters.dateFrom = filterDateFrom;
      if (filterDateTo) filters.dateTo = filterDateTo;
      if (filterType) filters.type = filterType;
      if (filterSender) {
        const member = chats.flatMap((c: any) => c.members || []).find((m: any) => m.user?.username?.toLowerCase() === filterSender.toLowerCase());
        if (member) filters.senderId = member.user.id;
      }
      try {
        const data = await messagesApi.search(query.trim(), filters);
        setResults(data);
        setFilterBlocked(false);
      } catch (err: any) {
        if (err?.upgrade) {
          // Free tier: fall back to plain text search, flag the upsell once.
          setFilterBlocked(true);
          try {
            const data = await messagesApi.search(query.trim(), {});
            setResults(data);
          } catch {
            setResults([]);
          }
        } else {
          setResults([]);
        }
      }
    } catch {}
    setLoading(false);
  }, [query, filterDateFrom, filterDateTo, filterType, filterSender, chats]);

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(doSearch, 300);
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, [doSearch]);

  const handleResultClick = (result: SearchResult) => {
    const chat = chats.find((c) => c.id === result.chatId);
    if (chat) onSelectChat(chat);
    setOpen(false);
    setQuery("");
    setResults([]);
  };

  const formatTime = (dateStr: string) => {
    const d = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - d.getTime();
    if (diff < 86400000) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return d.toLocaleDateString();
  };

  const highlightMatch = (text: string, q: string) => {
    if (!q) return text;
    const idx = text.toLowerCase().indexOf(q.toLowerCase());
    if (idx === -1) return text;
    return (
      <>
        {text.slice(0, idx)}
        <span className="text-green-400 font-medium">{text.slice(idx, idx + q.length)}</span>
        {text.slice(idx + q.length)}
      </>
    );
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        aria-label="Search messages across all chats"
        className="w-10 h-10 flex items-center justify-center text-gray-400 hover:text-white hover:bg-gray-800 rounded-lg transition-colors"
        title="Search all messages"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
      </button>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-16 bg-black/50" onClick={() => { setOpen(false); setQuery(""); setResults([]); }}>
      <div className="w-full max-w-lg bg-gray-900 rounded-2xl border border-gray-800 shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-800">
          <svg className="w-5 h-5 text-gray-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            placeholder="Search messages across all chats..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="flex-1 bg-transparent text-white text-sm outline-none placeholder-gray-500"
          />
          {loading && <div className="animate-spin w-4 h-4 border-2 border-green-500 border-t-transparent rounded-full" />}
          <button onClick={() => setShowFilters(!showFilters)} className={`p-1 rounded transition-colors ${showFilters ? "text-green-400" : "text-gray-400 hover:text-white"}`} title="Filters">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
            </svg>
          </button>
          <button onClick={() => { setOpen(false); setQuery(""); setResults([]); }} className="text-gray-400 hover:text-white">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {showFilters && (
          <div className="px-4 py-2 border-b border-gray-800 flex flex-wrap gap-2">
            <input type="date" value={filterDateFrom} onChange={(e) => setFilterDateFrom(e.target.value)}
              className="bg-gray-800 text-white text-xs rounded px-2 py-1 border border-gray-700 w-32" placeholder="From" />
            <input type="date" value={filterDateTo} onChange={(e) => setFilterDateTo(e.target.value)}
              className="bg-gray-800 text-white text-xs rounded px-2 py-1 border border-gray-700 w-32" placeholder="To" />
            <select value={filterType} onChange={(e) => setFilterType(e.target.value)}
              className="bg-gray-800 text-white text-xs rounded px-2 py-1 border border-gray-700">
              <option value="">All types</option>
              <option value="text">Text</option>
              <option value="image">Images</option>
              <option value="video">Videos</option>
              <option value="audio">Audio</option>
              <option value="file">Files</option>
            </select>
            <input type="text" value={filterSender} onChange={(e) => setFilterSender(e.target.value)}
              className="bg-gray-800 text-white text-xs rounded px-2 py-1 border border-gray-700 w-28" placeholder="Sender username" />
            {filterBlocked && (
              <p className="w-full text-[11px] text-yellow-400/90">
                Date/type/sender filters need Premium — showing plain text results. See Settings → Subscription.
              </p>
            )}
          </div>
        )}

        <div className="max-h-[60vh] overflow-y-auto">
          {results.length === 0 && query.trim().length >= 2 && !loading && (
            <p className="text-gray-500 text-xs text-center py-6">No results found</p>
          )}
          {results.map((result) => (
            <button
              key={result.id}
              onClick={() => handleResultClick(result)}
              className="w-full px-4 py-3 text-left hover:bg-gray-800/50 transition-colors border-b border-gray-800/50 flex items-start gap-3"
            >
              <div className="w-9 h-9 rounded-full bg-green-600 flex items-center justify-center text-xs font-bold text-white flex-shrink-0 overflow-hidden mt-0.5">
                {result.chatAvatar ? (
                  <img src={resolveMediaUrl(result.chatAvatar)} alt="" className="w-full h-full object-cover" />
                ) : (
                  result.chatName.charAt(0).toUpperCase()
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-white text-sm font-medium truncate">{result.chatName}</span>
                  <span className="text-gray-500 text-[10px] flex-shrink-0">{formatTime(result.createdAt)}</span>
                </div>
                <div className="flex items-center gap-1 mt-0.5">
                  <span className="text-green-400 text-xs">{result.sender.username}:</span>
                  <p className="text-gray-400 text-xs truncate">
                    {result.text ? highlightMatch(result.text, query) : result.type === "image" ? "Photo" : result.type === "video" ? "Video" : result.type === "audio" ? "Audio" : result.type === "file" ? "File" : "Message"}
                  </p>
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
