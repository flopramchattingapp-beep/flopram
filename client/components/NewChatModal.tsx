"use client";

import { useState } from "react";
import { User } from "@/lib/types";
import ContactSyncModal from "./ContactSyncModal";

interface NewChatModalProps {
  users: User[];
  onSelect: (user: User) => void;
  onCreateGroup: (name: string, userIds: string[]) => void;
  onClose: () => void;
}

export default function NewChatModal({ users, onSelect, onCreateGroup, onClose }: NewChatModalProps) {
  const [search, setSearch] = useState("");
  const [isGroup, setIsGroup] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showContactSync, setShowContactSync] = useState(false);

  const filtered = users.filter((u) =>
    u.username.toLowerCase().includes(search.toLowerCase())
  );

  const toggleUser = (userId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const handleCreateGroup = () => {
    if (selectedIds.size < 1 || !groupName.trim()) return;
    onCreateGroup(groupName.trim(), Array.from(selectedIds));
  };

  const handleDirectChat = (user: User) => {
    onSelect(user);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div
        className="bg-gray-900 rounded-2xl w-96 max-w-[calc(100vw-2rem)] max-h-[70vh] flex flex-col border border-gray-800 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-gray-800">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-white font-medium">{isGroup ? "New Group" : "New Chat"}</h2>
            <button onClick={onClose} className="text-gray-400 hover:text-white transition-colors">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div className="flex items-center gap-2 mb-3">
            <button
              onClick={() => { setIsGroup(false); setSelectedIds(new Set()); setGroupName(""); }}
              className={`px-3 py-1.5 text-xs font-medium rounded-full transition-colors ${
                !isGroup ? "bg-green-600 text-white" : "bg-gray-800 text-gray-400 hover:text-white"
              }`}
            >
              Direct
            </button>
            <button
              onClick={() => setIsGroup(true)}
              className={`px-3 py-1.5 text-xs font-medium rounded-full transition-colors ${
                isGroup ? "bg-green-600 text-white" : "bg-gray-800 text-gray-400 hover:text-white"
              }`}
            >
              Group
            </button>
          </div>

          {isGroup && (
            <input
              type="text"
              placeholder="Group name..."
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              className="w-full px-3 py-2 mb-2 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 text-sm"
            />
          )}

          <input
            type="text"
            placeholder="Search users..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
            className="w-full px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 text-sm"
          />
          {!isGroup && (
            <button
              onClick={() => setShowContactSync(true)}
              className="w-full mt-2 px-3 py-2 bg-gray-800 text-gray-400 hover:text-green-400 rounded-lg text-xs text-left transition-colors border border-gray-700 hover:border-green-600/50"
            >
              📱 Sync phone contacts
            </button>
          )}
        </div>

        {isGroup && selectedIds.size > 0 && (
          <div className="px-4 py-2 border-b border-gray-800">
            <div className="flex flex-wrap gap-1.5">
              {filtered
                .filter((u) => selectedIds.has(u.id))
                .map((u) => (
                  <span
                    key={u.id}
                    className="inline-flex items-center gap-1 px-2 py-1 bg-green-600/20 text-green-400 rounded-full text-xs"
                  >
                    @{u.username}
                    <button onClick={() => toggleUser(u.id)} className="hover:text-white">
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </span>
                ))}
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="text-gray-500 text-sm text-center py-8">No users found</p>
          ) : (
            filtered.map((u) => (
              <button
                key={u.id}
                onClick={() => isGroup ? toggleUser(u.id) : handleDirectChat(u)}
                className={`w-full p-3 text-left hover:bg-gray-800 transition-colors flex items-center gap-3 ${
                  isGroup && selectedIds.has(u.id) ? "bg-gray-800" : ""
                }`}
              >
                {isGroup && (
                  <div className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 ${
                    selectedIds.has(u.id)
                      ? "bg-green-600 border-green-600"
                      : "border-gray-600"
                  }`}>
                    {selectedIds.has(u.id) && (
                      <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                  </div>
                )}
                <div className="w-10 h-10 rounded-full bg-green-600 flex items-center justify-center text-sm font-bold text-white flex-shrink-0">
                  {u.username.charAt(0).toUpperCase()}
                </div>
                <div>
                  <span className="text-white text-sm font-medium">@{u.username}</span>
                  <p className="text-gray-500 text-xs">{u.email}</p>
                </div>
              </button>
            ))
          )}
        </div>

        {isGroup && (
          <div className="p-3 border-t border-gray-800">
            <button
              onClick={handleCreateGroup}
              disabled={selectedIds.size < 1 || !groupName.trim()}
              className="w-full py-2.5 bg-green-600 text-white rounded-lg font-medium text-sm hover:bg-green-500 transition-colors disabled:opacity-40"
            >
              Create Group ({selectedIds.size} member{selectedIds.size !== 1 ? "s" : ""})
            </button>
          </div>
        )}
      </div>
      {showContactSync && (
        <ContactSyncModal
          onClose={() => setShowContactSync(false)}
          onSelectUser={(u: any) => {
            if (u._startChat) return;
            onSelect(u);
            onClose();
          }}
        />
      )}
    </div>
  );
}
