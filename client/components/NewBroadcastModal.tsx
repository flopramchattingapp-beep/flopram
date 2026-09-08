"use client";

import { useState } from "react";
import { User } from "@/lib/types";
import { resolveMediaUrl } from "@/lib/media";

interface NewBroadcastModalProps {
  users: User[];
  onCreate: (name: string, memberIds: string[]) => void;
  onClose: () => void;
}

export default function NewBroadcastModal({ users, onCreate, onClose }: NewBroadcastModalProps) {
  const [name, setName] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");

  const filtered = users.filter((u) =>
    u.username.toLowerCase().includes(search.toLowerCase())
  );

  const toggleUser = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const handleCreate = () => {
    if (!name.trim() || selectedIds.size === 0) return;
    onCreate(name.trim(), Array.from(selectedIds));
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-gray-900 rounded-xl w-full max-w-sm shadow-2xl border border-gray-800" onClick={(e) => e.stopPropagation()}>
        <div className="p-4 border-b border-gray-800 flex items-center justify-between">
          <h3 className="text-white font-medium">New Broadcast List</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-white">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <div className="p-3 space-y-2">
          <input type="text" value={name} onChange={(e) => setName(e.target.value)}
            placeholder="Broadcast list name..."
            className="w-full px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 text-sm focus:outline-none focus:border-green-500" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Search contacts..."
            className="w-full px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 text-sm focus:outline-none focus:border-green-500" />
        </div>

        <div className="max-h-64 overflow-y-auto">
          {filtered.map((u) => (
            <button key={u.id} onClick={() => toggleUser(u.id)}
              className={`w-full px-4 py-3 flex items-center gap-3 transition-colors ${selectedIds.has(u.id) ? "bg-green-600/10" : "hover:bg-gray-800"}`}>
              <div className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 ${selectedIds.has(u.id) ? "bg-green-600 border-green-600" : "border-gray-600"}`}>
                {selectedIds.has(u.id) && <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>}
              </div>
              <div className="w-8 h-8 rounded-full bg-green-600 flex items-center justify-center text-xs font-bold text-white overflow-hidden">
                {u.avatar ? <img src={resolveMediaUrl(u.avatar)} alt="" className="w-full h-full object-cover" /> : u.username.charAt(0).toUpperCase()}
              </div>
              <span className="text-white text-sm truncate">{u.username}</span>
            </button>
          ))}
        </div>

        <div className="p-3 border-t border-gray-800">
          <button onClick={handleCreate} disabled={!name.trim() || selectedIds.size === 0}
            className="w-full py-2.5 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-500 disabled:opacity-40 transition-colors">
            Create Broadcast ({selectedIds.size} recipients)
          </button>
        </div>
      </div>
    </div>
  );
}
