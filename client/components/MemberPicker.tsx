"use client";

import { useState, useRef, useEffect } from "react";

interface Member {
  id: string;
  username: string;
  avatar: string | null;
}

interface MemberPickerProps {
  members: Member[];
  onSelect: (username: string) => void;
  query: string;
  onClose: () => void;
}

export default function MemberPicker({ members, onSelect, query, onClose }: MemberPickerProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const filtered = members.filter((m) =>
    m.username.toLowerCase().startsWith(query.toLowerCase())
  ).slice(0, 6);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((i) => Math.min(i + 1, filtered.length - 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === "Enter" || e.key === "Tab") {
        if (filtered.length > 0) {
          e.preventDefault();
          onSelect(filtered[selectedIndex].username);
        }
      } else if (e.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [filtered, selectedIndex, onSelect, onClose]);

  if (filtered.length === 0) return null;

  return (
    <div
      ref={listRef}
      className="absolute bottom-full left-0 mb-1 w-64 bg-gray-800 border border-gray-700 rounded-xl shadow-xl z-50 overflow-hidden"
    >
      <div className="px-3 py-1.5 text-[10px] text-gray-500 uppercase tracking-wider border-b border-gray-700">
        Members
      </div>
      {filtered.map((m, i) => (
        <button
          key={m.id}
          onClick={() => onSelect(m.username)}
          className={`w-full px-3 py-2 text-left flex items-center gap-2 transition-colors ${
            i === selectedIndex ? "bg-green-600/20" : "hover:bg-gray-700"
          }`}
        >
          <div className="w-7 h-7 rounded-full bg-green-600 flex items-center justify-center text-xs font-bold text-white flex-shrink-0">
            {m.username.charAt(0).toUpperCase()}
          </div>
          <span className="text-sm text-white">@{m.username}</span>
        </button>
      ))}
    </div>
  );
}
