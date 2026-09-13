"use client";

import { useState, useEffect } from "react";
import { BarChart3, Plus, Check, Loader2 } from "lucide-react";
import { messagesApi } from "@/lib/api";
import { useSocket } from "@/hooks/useSocket";
import { Poll } from "@/lib/types";

interface PollMessageProps {
  chatId: string;
  currentUserId?: string;
  compact?: boolean;
  /** When set, render only this poll (e.g. scoped inside a message bubble). */
  pollId?: string | null;
}

function parseOptions(raw: string): string[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

/**
 * Chat-scoped polls: vote list with live counts plus a creation form.
 * Backed by messagesApi.getPolls / votePoll / createPoll.
 */
export default function PollMessage({ chatId, currentUserId, compact = false, pollId = null }: PollMessageProps) {
  const [polls, setPolls] = useState<Poll[]>([]);
  const [loading, setLoading] = useState(true);
  const [votingId, setVotingId] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState<string[]>(["", ""]);
  const [creating, setCreating] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const data = await messagesApi.getPolls(chatId);
      setPolls(Array.isArray(data) ? data : []);
    } catch {
      setPolls([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [chatId]);

  const { emitPollCreated, emitPollVoted } = useSocket({
    onPollCreated: (data) => {
      if (data.chatId !== chatId || !data.poll) return;
      setPolls((prev) => (prev.some((p) => p.id === data.poll.id) ? prev : [data.poll, ...prev]));
    },
    onPollVoted: (data) => {
      if (data.chatId !== chatId || !data.poll) return;
      setPolls((prev) => prev.map((p) => (p.id === data.pollId ? { ...p, ...data.poll } : p)));
    },
  });

  const handleVote = async (pollId: string, optionIndex: number) => {
    setVotingId(pollId + ":" + optionIndex);
    setError(null);
    try {
      const updated = await messagesApi.votePoll(pollId, optionIndex);
      setPolls((prev) => prev.map((p) => (p.id === pollId ? { ...p, ...updated } : p)));
      emitPollVoted(chatId, pollId, updated);
    } catch {
      setError("Could not record your vote. Try again.");
    } finally {
      setVotingId(null);
    }
  };

  const handleCreate = async () => {
    const valid = options.map((o) => o.trim()).filter(Boolean);
    if (!question.trim() || valid.length < 2) return;
    setCreating(true);
    setError(null);
    try {
      const poll = await messagesApi.createPoll(chatId, question.trim(), valid);
      setPolls((prev) => [poll, ...prev]);
      emitPollCreated(chatId, poll);
      setQuestion("");
      setOptions(["", ""]);
      setShowCreate(false);
    } catch (e: any) {
      setError(e?.message || "Could not create poll.");
    } finally {
      setCreating(false);
    }
  };

  const renderPoll = (poll: Poll) => {
    const opts = parseOptions(poll.options);
    const total = poll.votes?.length || 0;
    const counts = countVotes(poll.votes, opts.length);
    const myVote = poll.votes?.find((v) => v.userId === currentUserId)?.optionIndex;
    return (
      <div key={poll.id} className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-brand-400 flex-shrink-0" />
          <p className="text-sm text-white font-medium flex-1 min-w-0">{poll.question}</p>
        </div>
        <div className="mt-2 space-y-1.5">
          {opts.map((opt, i) => {
            const c = counts[i] || 0;
            const pct = total > 0 ? Math.round((c / total) * 100) : 0;
            const mine = myVote === i;
            return (
              <button
                key={i}
                onClick={() => handleVote(poll.id, i)}
                disabled={votingId !== null}
                className={`relative w-full text-left rounded-lg border overflow-hidden transition-all active:scale-[0.99] disabled:opacity-70 ${
                  mine ? "border-brand-500/50" : "border-white/10 hover:border-white/25"
                }`}
              >
                <span className="absolute inset-y-0 left-0 bg-brand-500/15 transition-all" style={{ width: `${pct}%` }} />
                <span className="relative flex items-center gap-2 px-2.5 py-1.5 text-xs text-white">
                  {votingId === poll.id + ":" + i ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin flex-shrink-0" />
                  ) : mine ? (
                    <Check className="w-3.5 h-3.5 text-brand-400 flex-shrink-0" />
                  ) : null}
                  <span className="flex-1 min-w-0 truncate">{opt}</span>
                  <span className="text-white/40 tabular-nums flex-shrink-0">{pct}% · {c}</span>
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-[11px] text-white/30 tabular-nums">
          {total} vote{total === 1 ? "" : "s"}
          {poll.createdAt ? ` · ${new Date(poll.createdAt).toLocaleDateString()}` : ""}
        </p>
      </div>
    );
  };

  return (
    <div className="space-y-2">
      {error && <p className="text-red-400 text-xs">{error}</p>}
      {loading ? (
        <div className="space-y-2">
          {[0, 1].map((i) => <div key={i} className="rounded-xl bg-white/[0.04] border border-white/[0.06] h-24 animate-pulse" />)}
        </div>
      ) : pollId && !polls.some((p) => p.id === pollId) ? (
        <p className="text-white/35 text-xs py-1">This poll is no longer available.</p>
      ) : (pollId ? polls.filter((p) => p.id === pollId) : polls).length === 0 && !showCreate && !pollId ? (
        <p className="text-gray-600 text-xs py-1">No polls yet — create the first one below.</p>
      ) : (
        <div className={compact ? "grid gap-2" : "space-y-2"}>{(pollId ? polls.filter((p) => p.id === pollId) : polls).map(renderPoll)}</div>
      )}
      {!pollId && (!showCreate ? (
        <button
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-1.5 text-brand-400 text-xs font-medium hover:text-brand-300 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" /> New poll
        </button>
      ) : (
        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3 space-y-2">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Poll question"
            maxLength={140}
            className="w-full px-2.5 py-2 bg-ink-950 border border-white/10 rounded-lg text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-brand-500"
          />
          {options.map((opt, i) => (
            <input
              key={i}
              value={opt}
              onChange={(e) => {
                const next = [...options];
                next[i] = e.target.value;
                setOptions(next);
              }}
              placeholder={`Option ${i + 1}`}
              maxLength={60}
              className="w-full px-2.5 py-1.5 bg-ink-950 border border-white/10 rounded-lg text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-brand-500"
            />
          ))}
          <div className="flex gap-2">
            {options.length < 6 && (
              <button onClick={() => setOptions((prev) => [...prev, ""])} className="text-brand-400 text-xs hover:text-brand-300">
                + Add option
              </button>
            )}
            <span className="flex-1" />
            <button onClick={() => { setShowCreate(false); setQuestion(""); setOptions(["", ""]); }} className="px-3 py-1.5 text-xs text-white/50 hover:text-white">
              Cancel
            </button>
            <button
              onClick={handleCreate}
              disabled={creating || !question.trim() || options.filter((o) => o.trim()).length < 2}
              className="px-4 py-1.5 rounded-lg bg-brand-500 text-white text-xs font-medium hover:bg-brand-600 disabled:opacity-40 flex items-center gap-1.5"
            >
              {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Create
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

function countVotes(votes: Poll["votes"], len: number) {
  const counts: Record<number, number> = {};
  (votes || []).forEach((v) => {
    if (v.optionIndex >= 0 && v.optionIndex < len) counts[v.optionIndex] = (counts[v.optionIndex] || 0) + 1;
  });
  return counts;
}
