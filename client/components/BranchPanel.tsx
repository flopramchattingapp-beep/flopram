"use client";

import { useState, useEffect } from "react";
import { featuresApi } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";

interface Branch {
  id: string;
  title: string;
  status: string;
  parentMessageId: string;
  branchMessages: { id: string; text: string; createdAt: string }[];
}

interface BranchPanelProps {
  chatId: string;
  parentMessageId: string;
  onClose: () => void;
  onMerge: (message: any) => void;
}

export default function BranchPanel({ chatId, parentMessageId, onClose, onMerge }: BranchPanelProps) {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [activeBranch, setActiveBranch] = useState<Branch | null>(null);
  const [newText, setNewText] = useState("");
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(true);
  const { addToast } = useToast();

  useEffect(() => {
    featuresApi
      .getBranches(chatId)
      .then((data) => {
        const list = Array.isArray(data) ? data : data.branches || [];
        setBranches(list.filter((b: Branch) => b.parentMessageId === parentMessageId || !parentMessageId));
      })
      .catch(() => {})
      .finally(() => setFetching(false));
  }, [chatId, parentMessageId]);

  const handleCreate = async (title?: string) => {
    setLoading(true);
    try {
      const branch = await featuresApi.createBranch(chatId, parentMessageId, title);
      setBranches((prev) => [branch, ...prev]);
      setActiveBranch(branch);
    } catch {
      addToast("Error", "Failed to create branch");
    } finally {
      setLoading(false);
    }
  };

  const handleSendMessage = async () => {
    if (!newText.trim() || !activeBranch) return;
    setLoading(true);
    try {
      const msg = await featuresApi.addBranchMessage(activeBranch.id, newText);
      setActiveBranch((prev) =>
        prev ? { ...prev, branchMessages: [...(prev.branchMessages || []), msg] } : prev
      );
      setNewText("");
    } catch {
      addToast("Error", "Failed to add message");
    } finally {
      setLoading(false);
    }
  };

  const handleMerge = async () => {
    if (!activeBranch) return;
    setLoading(true);
    try {
      const result = await featuresApi.mergeBranch(activeBranch.id);
      addToast("Merged", "Branch merged into conversation");
      onMerge(result);
    } catch {
      addToast("Error", "Failed to merge branch");
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (branchId: string) => {
    try {
      await featuresApi.deleteBranch(branchId);
      setBranches((prev) => prev.filter((b) => b.id !== branchId));
      if (activeBranch?.id === branchId) setActiveBranch(null);
    } catch {
      addToast("Error", "Failed to delete branch");
    }
  };

  return (
    <div className="w-80 h-full bg-gray-900 border-l border-gray-700 flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-700">
        <h3 className="text-sm font-semibold text-white">
          {activeBranch ? activeBranch.title || "Branch" : "Branches"}
        </h3>
        <div className="flex items-center gap-2">
          {activeBranch && (
            <button
              onClick={() => setActiveBranch(null)}
              className="text-gray-400 hover:text-white text-xs"
            >
              ← Back
            </button>
          )}
          <button onClick={onClose} className="text-gray-400 hover:text-white">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      {activeBranch ? (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {activeBranch.branchMessages?.map((msg) => (
              <div key={msg.id} className="bg-gray-800 rounded-lg p-3 text-sm text-gray-200">
                {msg.text}
              </div>
            ))}
            {(!activeBranch.branchMessages || activeBranch.branchMessages.length === 0) && (
              <p className="text-gray-500 text-sm text-center py-8">No messages yet. Start typing below.</p>
            )}
          </div>
          <div className="border-t border-gray-700 p-3 flex flex-col gap-2">
            <div className="flex gap-2">
              <input
                type="text"
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSendMessage()}
                placeholder="Add a message..."
                className="flex-1 px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg text-sm text-white placeholder-gray-500 focus:outline-none focus:border-green-500"
              />
              <button
                onClick={handleSendMessage}
                disabled={!newText.trim() || loading}
                className="px-3 py-2 bg-green-600 text-white text-sm rounded-lg hover:bg-green-500 transition-colors disabled:opacity-50"
              >
                Send
              </button>
            </div>
            <div className="flex gap-2">
              <button
                onClick={handleMerge}
                disabled={loading}
                className="flex-1 px-3 py-2 bg-green-600/20 text-green-400 text-sm rounded-lg border border-green-600/30 hover:bg-green-600/30 transition-colors disabled:opacity-50"
              >
                Merge to Chat
              </button>
              <button
                onClick={() => handleDelete(activeBranch.id)}
                className="px-3 py-2 bg-red-600/20 text-red-400 text-sm rounded-lg border border-red-600/30 hover:bg-red-600/30 transition-colors"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          <button
            onClick={() => handleCreate()}
            disabled={loading}
            className="w-full px-3 py-2.5 bg-green-600/20 text-green-400 text-sm rounded-lg border border-green-600/30 hover:bg-green-600/30 transition-colors disabled:opacity-50 mb-3"
          >
            + New Branch
          </button>
          {fetching ? (
            <div className="text-center py-8 text-gray-500 text-sm">Loading branches...</div>
          ) : branches.length === 0 ? (
            <div className="text-center py-8 text-gray-500 text-sm">No branches yet</div>
          ) : (
            branches.map((b) => (
              <button
                key={b.id}
                onClick={() => setActiveBranch(b)}
                className="w-full text-left px-4 py-3 bg-gray-800 border border-gray-700 rounded-lg hover:bg-gray-750 hover:bg-gray-700/70 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm text-white font-medium">{b.title || "Untitled Branch"}</span>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full ${
                    b.status === "merged"
                      ? "bg-green-600/20 text-green-400"
                      : "bg-gray-700 text-gray-400"
                  }`}>
                    {b.status || "draft"}
                  </span>
                </div>
                <p className="text-[11px] text-gray-400 mt-1">
                  {b.branchMessages?.length || 0} messages
                </p>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
