"use client";

import { useState } from "react";
import { authApi, chatsApi } from "@/lib/api";

interface ContactSyncModalProps {
  onClose: () => void;
  onSelectUser: (user: any) => void;
}

export default function ContactSyncModal({ onClose, onSelectUser }: ContactSyncModalProps) {
  const [contacts, setContacts] = useState<string>("");
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [synced, setSynced] = useState(false);

  const handleSync = async () => {
    const lines = contacts.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) return;
    setLoading(true);
    try {
      const found = await authApi.syncContacts(lines);
      setResults(found);
      setSynced(true);
    } catch {
      setResults([]);
      setSynced(true);
    } finally {
      setLoading(false);
    }
  };

  const handleStartChat = async (userId: string) => {
    try {
      const chat = await chatsApi.create({ participantId: userId });
      onSelectUser({ ...chat, _startChat: true });
      onClose();
    } catch {}
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div
        className="bg-gray-900 rounded-2xl w-96 max-h-[70vh] flex flex-col border border-gray-800 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-gray-800">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-white font-medium">Sync Contacts</h2>
            <button onClick={onClose} className="text-gray-400 hover:text-white transition-colors">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          <p className="text-gray-400 text-xs mb-3">
            Paste phone numbers (one per line) to find contacts on Flopram.
          </p>
          {!synced ? (
            <>
              <textarea
                value={contacts}
                onChange={(e) => setContacts(e.target.value)}
                placeholder={"+1234567890\n+0987654321\n..."}
                rows={6}
                className="w-full px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 text-sm resize-none"
              />
              <button
                onClick={handleSync}
                disabled={loading || !contacts.trim()}
                className="w-full mt-3 py-2.5 bg-green-600 text-white rounded-lg font-medium text-sm hover:bg-green-500 transition-colors disabled:opacity-40"
              >
                {loading ? "Syncing..." : "Find Contacts"}
              </button>
            </>
          ) : (
            <div className="flex-1 overflow-y-auto max-h-[40vh]">
              {results.length === 0 ? (
                <p className="text-gray-500 text-sm text-center py-6">No contacts found on Flopram.</p>
              ) : (
                results.map((u: any) => (
                  <button
                    key={u.id}
                    onClick={() => handleStartChat(u.id)}
                    className="w-full p-3 text-left hover:bg-gray-800 transition-colors flex items-center gap-3"
                  >
                    <div className="w-10 h-10 rounded-full bg-green-600 flex items-center justify-center text-sm font-bold text-white flex-shrink-0">
                      {u.username?.charAt(0)?.toUpperCase() || "?"}
                    </div>
                    <div>
                      <span className="text-white text-sm font-medium">@{u.username}</span>
                      <p className="text-gray-500 text-xs">{u.phone || ""}</p>
                    </div>
                  </button>
                ))
              )}
              <button
                onClick={() => { setSynced(false); setContacts(""); setResults([]); }}
                className="w-full mt-2 py-2 text-sm text-gray-400 hover:text-white transition-colors"
              >
                Sync more contacts
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
