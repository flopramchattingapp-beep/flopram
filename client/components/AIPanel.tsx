"use client";

import { useMemo, useState } from "react";
import {
  Sparkles,
  FileText,
  PenLine,
  Languages,
  Search,
  BarChart3,
  FolderKanban,
  ChevronRight,
  X,
  Loader2,
  Copy,
  Check,
  MessageCircle,
} from "lucide-react";
import { Chat } from "@/lib/types";
import { aiApi, messagesApi, launchApi } from "@/lib/api";
import { resolveMediaUrl } from "@/lib/media";

interface AIPanelProps {
  onChatStart: (initialMessage?: string, contextLabel?: string) => void;
  chats?: Chat[];
  currentUserId?: string;
  onOpenChat?: (chat: Chat) => void;
}

type ActionId = "summarize" | "draft" | "translate" | "find" | "poll" | "organize";

const ACTIONS: { id: ActionId; title: string; body: string; Icon: typeof FileText; tint: string }[] = [
  { id: "summarize", title: "Summarize Conversation", body: "Catch up on any chat in seconds.", Icon: FileText, tint: "from-[#2f7bff] to-[#0ea5e9]" },
  { id: "draft", title: "Draft a Reply", body: "Three replies in your voice.", Icon: PenLine, tint: "from-[#0ea5e9] to-[#22d3ee]" },
  { id: "translate", title: "Translate", body: "Any message, any language.", Icon: Languages, tint: "from-[#7c3aed] to-[#2f7bff]" },
  { id: "find", title: "Find Something", body: "Search every chat at once.", Icon: Search, tint: "from-[#22d3ee] to-[#34d399]" },
  { id: "poll", title: "Create a Poll", body: "Decide together, quickly.", Icon: BarChart3, tint: "from-[#f59e0b] to-[#f97316]" },
  { id: "organize", title: "Organize Messages", body: "Tidy chats into folders.", Icon: FolderKanban, tint: "from-[#34d399] to-[#22d3ee]" },
];

const LANGS = ["English", "Spanish", "French", "German", "Portuguese", "Arabic", "Hindi", "Chinese", "Japanese"];

function chatLabel(c: Chat, me?: string): string {
  if (c.name) return c.name;
  const other = (c.members || []).find((m: any) => (m.id || m.userId) !== me);
  return (other as any)?.username || (other as any)?.user?.username || "Chat";
}

function transcriptOf(msgs: any[], me?: string, limit = 30): string {
  return msgs
    .slice(-limit)
    .map((m: any) => {
      const who = m.senderId === me || m.sender?.id === me ? "Me" : m.sender?.username || "Them";
      const body = m.text || (m.type && m.type !== "text" ? `[${m.type}]` : "");
      return `${who}: ${body}`;
    })
    .filter((l) => l.trim().length > 3)
    .join("\n");
}

export function AiMark({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const dims = size === "lg" ? "w-16 h-16" : size === "sm" ? "w-6 h-6" : "w-11 h-11";
  const icon = size === "lg" ? "w-8 h-8" : size === "sm" ? "w-3.5 h-3.5" : "w-5 h-5";
  return (
    <span className={`relative ${dims} flex-shrink-0`} aria-hidden>
      <span className="absolute -inset-2 rounded-full bg-[radial-gradient(circle,rgba(34,211,238,0.22),transparent_70%)]" />
      <span className={`relative ${dims} rounded-2xl bg-gradient-to-br from-[#2f7bff] via-[#0ea5e9] to-[#22d3ee] flex items-center justify-center shadow-[0_10px_28px_-10px_rgba(47,123,255,0.65),inset_0_1px_0_rgba(255,255,255,0.25)]`}>
        <Sparkles className={`${icon} text-white`} strokeWidth={2} />
      </span>
    </span>
  );
}

export default function AIPanel({ onChatStart, chats = [], currentUserId, onOpenChat }: AIPanelProps) {
  const [input, setInput] = useState("");
  const [openAction, setOpenAction] = useState<ActionId | null>(null);
  const [pickedChatId, setPickedChatId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // translate workspace
  const [trText, setTrText] = useState("");
  const [trLang, setTrLang] = useState(LANGS[0]);
  const [trResult, setTrResult] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // find workspace
  const [findQuery, setFindQuery] = useState("");
  const [findResults, setFindResults] = useState<any[] | null>(null);
  const [finding, setFinding] = useState(false);

  // poll workspace
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState<string[]>(["", ""]);
  const [pollDone, setPollDone] = useState(false);

  // organize workspace
  const [folders, setFolders] = useState<any[] | null>(null);
  const [orgIdeas, setOrgIdeas] = useState<{ name: string; emoji: string; chatIds: string[] }[] | null>(null);
  const [orgRaw, setOrgRaw] = useState<string | null>(null);
  const [orgBusy, setOrgBusy] = useState(false);

  const pickedChat = useMemo(
    () => chats.find((c) => c.id === pickedChatId) || null,
    [chats, pickedChatId]
  );

  const open = (id: ActionId) => {
    setOpenAction((prev) => (prev === id ? null : id));
    setError(null);
    if (id === "organize") loadOrganize();
  };

  const needChat = (): Chat | null => {
    if (!pickedChat) {
      setError("Choose a conversation first.");
      return null;
    }
    return pickedChat;
  };

  const handleSummarize = async () => {
    const chat = needChat();
    if (!chat) return;
    setBusy(true);
    setError(null);
    try {
      const msgs = await messagesApi.list(chat.id);
      const t = transcriptOf(msgs, currentUserId, 30);
      if (!t) {
        setError("That conversation is empty — nothing to summarize yet.");
        return;
      }
      const name = chatLabel(chat, currentUserId);
      onChatStart(
        `Summarize this Flopram conversation with "${name}" in a few short bullets (key points, decisions, open questions):\n\n${t}`,
        `Summary · ${name}`
      );
    } catch (e: any) {
      setError(e?.message || "Could not load that conversation.");
    } finally {
      setBusy(false);
    }
  };

  const handleDraft = async () => {
    const chat = needChat();
    if (!chat) return;
    setBusy(true);
    setError(null);
    try {
      const msgs = await messagesApi.list(chat.id);
      const t = transcriptOf(msgs, currentUserId, 10);
      if (!t) {
        setError("That conversation is empty — nothing to reply to yet.");
        return;
      }
      const name = chatLabel(chat, currentUserId);
      onChatStart(
        `Draft 3 short reply options I could send in my Flopram conversation with "${name}". Match my tone. Number them 1-3, nothing else.\n\nRecent messages:\n${t}`,
        `Draft · ${name}`
      );
    } catch (e: any) {
      setError(e?.message || "Could not load that conversation.");
    } finally {
      setBusy(false);
    }
  };

  const handleTranslate = async () => {
    if (!trText.trim()) return;
    setBusy(true);
    setError(null);
    setTrResult(null);
    try {
      const r = await launchApi.translate(trText.trim(), trLang);
      if (r?.translated) setTrResult(r.translated);
      else setError("No translation returned.");
    } catch (e: any) {
      setError(e?.upgrade ? "Translation needs Flopram Premium — see Settings → Subscription." : e?.message || "Translation failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleFind = async () => {
    if (findQuery.trim().length < 2) {
      setError("Type at least 2 characters to search.");
      return;
    }
    setFinding(true);
    setError(null);
    try {
      const r = await messagesApi.search(findQuery.trim());
      setFindResults(Array.isArray(r) ? r.slice(0, 12) : []);
    } catch (e: any) {
      setError(e?.message || "Search failed.");
    } finally {
      setFinding(false);
    }
  };

  const handleCreatePoll = async () => {
    const chat = needChat();
    if (!chat) return;
    const valid = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!pollQuestion.trim() || valid.length < 2) {
      setError("Add a question and at least 2 options.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await messagesApi.createPoll(chat.id, pollQuestion.trim(), valid);
      setPollDone(true);
      setPollQuestion("");
      setPollOptions(["", ""]);
    } catch (e: any) {
      setError(e?.message || "Could not create the poll.");
    } finally {
      setBusy(false);
    }
  };

  const loadOrganize = async () => {
    if (folders !== null) return;
    try {
      const [f] = await Promise.all([launchApi.getFolders().catch(() => [])]);
      setFolders(Array.isArray(f) ? f : []);
    } catch {
      setFolders([]);
    }
  };

  const handleOrganizeIdeas = async () => {
    if (chats.length === 0) {
      setError("No chats to organize yet.");
      return;
    }
    setOrgBusy(true);
    setError(null);
    try {
      const names = chats.slice(0, 20).map((c) => `- ${chatLabel(c, currentUserId)}${c.isGroup ? " (group)" : ""}`).join("\n");
      const r: any = await aiApi.chat([
        {
          role: "user",
          content: `My Flopram chats:\n${names}\n\nSuggest up to 3 chat folders. Reply ONLY as JSON: {"folders":[{"name":"...","emoji":"...","chats":["exact chat name", ...]}]}. Use exact chat names from my list.`,
        },
      ]);
      const text: string = r.text || "";
      const m = text.match(/\{[\s\S]*\}/);
      if (!m) {
        setOrgRaw(text.slice(0, 400));
        return;
      }
      const parsed = JSON.parse(m[0]);
      const ideas = (parsed.folders || []).slice(0, 3).map((f: any) => ({
        name: String(f.name || "Folder").slice(0, 40),
        emoji: String(f.emoji || "📁").slice(0, 4),
        chatIds: chats
          .filter((c) => (f.chats || []).some((n: string) => chatLabel(c, currentUserId).toLowerCase() === String(n).toLowerCase()))
          .map((c) => c.id),
      }));
      setOrgIdeas(ideas);
      if (ideas.length === 0) setOrgRaw(text.slice(0, 400));
    } catch (e: any) {
      setError(e?.message || "Could not suggest folders.");
    } finally {
      setOrgBusy(false);
    }
  };

  const handleCreateFolder = async (name: string, emoji: string, chatIds: string[]) => {
    try {
      const f = await launchApi.createFolder(name, emoji, chatIds);
      setFolders((prev) => [...(prev || []), f]);
      setOrgIdeas((prev) => (prev || []).filter((i) => i.name !== name));
    } catch (e: any) {
      setError(e?.message || "Could not create folder.");
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    onChatStart(input.trim());
    setInput("");
  };

  const copyResult = async () => {
    if (!trResult) return;
    try {
      await navigator.clipboard.writeText(trResult);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const ChatPicker = ({ label }: { label: string }) => (
    <div>
      <p className="text-[11px] font-semibold tracking-[0.14em] text-white/35 mb-2">{label}</p>
      {chats.length === 0 ? (
        <p className="text-xs text-white/35">No conversations yet.</p>
      ) : (
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {chats.slice(0, 12).map((c) => {
            const name = chatLabel(c, currentUserId);
            const active = pickedChatId === c.id;
            const other = (c.members || []).find((m: any) => (m.id || m.userId) !== currentUserId) as any;
            const avatar = c.isGroup ? (c as any).avatar : other?.avatar || other?.user?.avatar;
            return (
              <button
                key={c.id}
                onClick={() => { setPickedChatId(c.id); setError(null); setPollDone(false); }}
                className={`flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-full border text-xs whitespace-nowrap transition-all active:scale-95 ${
                  active
                    ? "bg-[#2f7bff]/20 border-cyan-300/40 text-white"
                    : "bg-white/[0.04] border-white/10 text-white/60 hover:text-white hover:border-white/25"
                }`}
              >
                <span className="w-6 h-6 rounded-full bg-gradient-to-br from-[#2f7bff]/60 to-[#22d3ee]/50 flex items-center justify-center text-[10px] font-bold text-white overflow-hidden flex-shrink-0">
                  {avatar ? <img src={resolveMediaUrl(avatar)} alt="" className="w-full h-full object-cover" /> : name.charAt(0).toUpperCase()}
                </span>
                {name}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  const BusyBtn = ({ onClick, children, disabled }: { onClick: () => void; children: React.ReactNode; disabled?: boolean }) => (
    <button
      onClick={onClick}
      disabled={disabled || busy}
      className="w-full py-3 rounded-full bg-gradient-to-r from-[#2f7bff] to-[#0ea5e9] text-white text-sm font-semibold hover:brightness-110 active:scale-[0.99] transition-all disabled:opacity-50 flex items-center justify-center gap-2"
    >
      {busy && <Loader2 className="w-4 h-4 animate-spin" />}
      {children}
    </button>
  );

  return (
    <div className="w-full h-full min-h-0 bg-[#04060d] border-r border-white/[0.06] flex flex-col relative overflow-hidden">
      <div className="absolute inset-0 pointer-events-none">
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(100% 45% at 50% -5%, rgba(47,123,255,0.12), transparent 60%), radial-gradient(70% 35% at 95% 105%, rgba(34,211,238,0.07), transparent 60%), linear-gradient(180deg, #070b16 0%, #04060d 60%, #020409 100%)",
          }}
        />
      </div>

      {/* header */}
      <div className="relative px-4 sm:px-5 pt-5 pb-3 flex-shrink-0">
        <div className="flex items-center gap-3.5">
          <AiMark />
          <div className="min-w-0">
            <p className="text-[10px] font-bold tracking-[0.28em] text-cyan-300/80">FLOPRAM AI</p>
            <h2 className="text-[22px] font-bold tracking-tight text-white leading-tight">Flopram AI</h2>
            <p className="text-[13px] text-white/45">Your conversations, understood.</p>
          </div>
        </div>
      </div>

      <div className="relative flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 pb-4">
        {/* action cards */}
        <div className="grid grid-cols-2 gap-2.5">
          {ACTIONS.map(({ id, title, body, Icon, tint }) => {
            const openNow = openAction === id;
            return (
              <button
                key={id}
                onClick={() => open(id)}
                className={`text-left rounded-3xl p-3.5 border transition-all active:scale-[0.98] animate-rise ${
                  openNow
                    ? "bg-[#2f7bff]/[0.12] border-cyan-300/35 shadow-[0_10px_28px_-12px_rgba(47,123,255,0.5)]"
                    : "bg-white/[0.03] border-white/[0.07] hover:border-cyan-300/25 hover:bg-white/[0.05]"
                }`}
              >
                <span className={`w-9 h-9 rounded-2xl bg-gradient-to-br ${tint} flex items-center justify-center shadow-md`}>
                  <Icon className="w-[18px] h-[18px] text-white" />
                </span>
                <span className="block text-white text-[13px] font-semibold mt-2.5 leading-tight">{title}</span>
                <span className="block text-white/40 text-[11px] leading-snug mt-0.5">{body}</span>
              </button>
            );
          })}
        </div>

        {/* contextual workspace */}
        {openAction && (
          <div className="mt-2.5 rounded-3xl border border-cyan-300/20 bg-[#0a0f1c]/85 backdrop-blur-xl p-4 animate-pop-in">
            <div className="flex items-center gap-2 mb-3">
              <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
              <p className="text-xs font-semibold text-cyan-100">
                {ACTIONS.find((a) => a.id === openAction)?.title}
              </p>
              <button onClick={() => { setOpenAction(null); setError(null); }} aria-label="Close" className="ml-auto w-7 h-7 rounded-full bg-white/[0.06] flex items-center justify-center text-white/50 hover:text-white">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {(openAction === "summarize" || openAction === "draft" || openAction === "poll") && (
              <div className="space-y-3">
                <ChatPicker label="CONVERSATION" />
              </div>
            )}

            {openAction === "summarize" && (
              <div className="mt-3">
                <BusyBtn onClick={handleSummarize}>Summarize{pickedChat ? ` · ${chatLabel(pickedChat, currentUserId)}` : ""}</BusyBtn>
              </div>
            )}

            {openAction === "draft" && (
              <div className="mt-3">
                <BusyBtn onClick={handleDraft}>Draft replies{pickedChat ? ` · ${chatLabel(pickedChat, currentUserId)}` : ""}</BusyBtn>
              </div>
            )}

            {openAction === "translate" && (
              <div className="space-y-2.5">
                <textarea
                  value={trText}
                  onChange={(e) => setTrText(e.target.value)}
                  placeholder="Paste a message to translate…"
                  rows={3}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-white/[0.05] border border-white/10 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-300/40 resize-none"
                />
                <div className="flex gap-2">
                  <select
                    value={trLang}
                    onChange={(e) => setTrLang(e.target.value)}
                    className="flex-1 px-3 py-2.5 rounded-2xl bg-white/[0.05] border border-white/10 text-sm text-white focus:outline-none focus:border-cyan-300/40"
                  >
                    {LANGS.map((l) => <option key={l} value={l} className="bg-[#0a0f1c]">{l}</option>)}
                  </select>
                  <button
                    onClick={handleTranslate}
                    disabled={busy || !trText.trim()}
                    className="px-5 py-2.5 rounded-full bg-gradient-to-r from-[#2f7bff] to-[#0ea5e9] text-white text-sm font-semibold hover:brightness-110 disabled:opacity-50 flex items-center gap-2"
                  >
                    {busy && <Loader2 className="w-4 h-4 animate-spin" />} Translate
                  </button>
                </div>
                {trResult && (
                  <div className="rounded-2xl border border-cyan-300/20 bg-cyan-400/[0.06] p-3">
                    <div className="flex items-center gap-1.5 mb-1">
                      <Sparkles className="w-3 h-3 text-cyan-300" />
                      <span className="text-[10px] font-semibold tracking-[0.14em] text-cyan-200">FLOPRAM AI · {trLang.toUpperCase()}</span>
                      <button onClick={copyResult} aria-label="Copy translation" className="ml-auto text-white/40 hover:text-white flex items-center gap-1 text-[11px]">
                        {copied ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                        {copied ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <p className="text-sm text-white/90 leading-relaxed whitespace-pre-wrap">{trResult}</p>
                  </div>
                )}
              </div>
            )}

            {openAction === "find" && (
              <div className="space-y-2.5">
                <div className="flex gap-2">
                  <input
                    value={findQuery}
                    onChange={(e) => setFindQuery(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") handleFind(); }}
                    placeholder="Search all your chats…"
                    className="flex-1 min-w-0 px-3.5 py-2.5 rounded-full bg-white/[0.05] border border-white/10 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-300/40"
                  />
                  <button
                    onClick={handleFind}
                    disabled={finding || findQuery.trim().length < 2}
                    className="px-4 py-2.5 rounded-full bg-gradient-to-r from-[#2f7bff] to-[#0ea5e9] text-white text-sm font-semibold hover:brightness-110 disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {finding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  </button>
                </div>
                {findResults !== null && (
                  findResults.length === 0 ? (
                    <p className="text-xs text-white/40 text-center py-3">Nothing found — try different words.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-64 overflow-y-auto">
                      {findResults.map((r: any) => (
                        <button
                          key={r.id}
                          onClick={() => {
                            const c = chats.find((x) => x.id === r.chatId);
                            if (c && onOpenChat) onOpenChat(c);
                          }}
                          className="w-full text-left p-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.06] hover:border-cyan-300/25 transition-colors"
                        >
                          <p className="text-[11px] text-cyan-200 font-medium truncate">{r.chatName} · {r.sender?.username}</p>
                          <p className="text-[13px] text-white/80 truncate mt-0.5">{r.text || `[${r.type}]`}</p>
                        </button>
                      ))}
                    </div>
                  )
                )}
              </div>
            )}

            {openAction === "poll" && (
              <div className="space-y-2.5 mt-3">
                {pollDone ? (
                  <div className="rounded-2xl border border-emerald-400/25 bg-emerald-400/[0.07] p-3.5 text-center">
                    <Check className="w-5 h-5 text-emerald-300 mx-auto" />
                    <p className="text-sm text-white font-medium mt-1.5">Poll is live</p>
                    <p className="text-xs text-white/45 mt-0.5">Members can vote from the conversation.</p>
                    <button onClick={() => setPollDone(false)} className="mt-2 text-xs text-cyan-200 hover:text-white">Create another</button>
                  </div>
                ) : (
                  <>
                    <input
                      value={pollQuestion}
                      onChange={(e) => setPollQuestion(e.target.value)}
                      placeholder="Ask a question…"
                      maxLength={140}
                      className="w-full px-3.5 py-2.5 rounded-2xl bg-white/[0.05] border border-white/10 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-300/40"
                    />
                    {pollOptions.map((o, i) => (
                      <input
                        key={i}
                        value={o}
                        onChange={(e) => {
                          const n = [...pollOptions];
                          n[i] = e.target.value;
                          setPollOptions(n);
                        }}
                        placeholder={`Option ${i + 1}`}
                        maxLength={60}
                        className="w-full px-3.5 py-2 rounded-2xl bg-white/[0.05] border border-white/10 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-300/40"
                      />
                    ))}
                    <div className="flex items-center gap-2">
                      {pollOptions.length < 6 && (
                        <button onClick={() => setPollOptions((p) => [...p, ""])} className="text-cyan-200 text-xs font-medium hover:text-white">+ Add option</button>
                      )}
                      <span className="flex-1" />
                      <button
                        onClick={handleCreatePoll}
                        disabled={busy}
                        className="px-5 py-2.5 rounded-full bg-gradient-to-r from-[#f59e0b] to-[#f97316] text-white text-xs font-semibold hover:brightness-110 disabled:opacity-50 flex items-center gap-2"
                      >
                        {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Create poll
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {openAction === "organize" && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-4 px-1">
                  <span className="text-center">
                    <span className="block text-lg font-bold text-white tabular-nums">{chats.length}</span>
                    <span className="block text-[10px] text-white/40">chats</span>
                  </span>
                  <span className="text-center">
                    <span className="block text-lg font-bold text-white tabular-nums">{(folders || []).length}</span>
                    <span className="block text-[10px] text-white/40">folders</span>
                  </span>
                  <button
                    onClick={handleOrganizeIdeas}
                    disabled={orgBusy || chats.length === 0}
                    className="ml-auto px-4 py-2.5 rounded-full bg-gradient-to-r from-[#34d399] to-[#22d3ee] text-[#04060d] text-xs font-bold hover:brightness-110 disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {orgBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    Suggest folders
                  </button>
                </div>
                {orgIdeas && orgIdeas.length > 0 && (
                  <div className="space-y-1.5">
                    {orgIdeas.map((f) => (
                      <div key={f.name} className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.06]">
                        <span className="text-lg">{f.emoji}</span>
                        <div className="flex-1 min-w-0">
                          <p className="text-[13px] text-white font-medium truncate">{f.name}</p>
                          <p className="text-[11px] text-white/40 truncate">{f.chatIds.length} chats</p>
                        </div>
                        <button
                          onClick={() => handleCreateFolder(f.name, f.emoji, f.chatIds)}
                          disabled={f.chatIds.length === 0}
                          className="px-3.5 py-1.5 rounded-full bg-white text-black text-[11px] font-semibold hover:bg-white/90 disabled:opacity-40"
                        >
                          Create
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {orgRaw && (!orgIdeas || orgIdeas.length === 0) && (
                  <p className="text-xs text-white/60 leading-relaxed whitespace-pre-wrap">{orgRaw}</p>
                )}
                {(folders || []).length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(folders || []).map((f: any) => (
                      <span key={f.id} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/10 text-[11px] text-white/60">
                        {f.emoji} {f.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {error && <p className="text-rose-300/90 text-xs pt-1">{error}</p>}
          </div>
        )}

        {/* recent chats shortcut */}
        {chats.length > 0 && !openAction && (
          <div className="mt-4">
            <p className="text-[11px] font-bold tracking-[0.16em] text-white/30 pb-2">JUMP BACK IN</p>
            <div className="space-y-1">
              {chats.slice(0, 3).map((c) => {
                const name = chatLabel(c, currentUserId);
                return (
                  <button
                    key={c.id}
                    onClick={() => onOpenChat?.(c)}
                    className="w-full flex items-center gap-2.5 p-2 rounded-2xl hover:bg-white/[0.04] border border-transparent hover:border-white/[0.06] text-left transition-colors"
                  >
                    <MessageCircle className="w-4 h-4 text-cyan-300/70 flex-shrink-0" />
                    <span className="flex-1 min-w-0 text-[13px] text-white/75 truncate">{name}</span>
                    <ChevronRight className="w-3.5 h-3.5 text-white/25 flex-shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* ask bar */}
      <form onSubmit={handleSubmit} className="relative p-3 flex-shrink-0">
        <div className="rounded-full border border-white/10 bg-[#0a0f1c]/85 backdrop-blur-2xl p-1.5 pl-4 flex items-center gap-2 shadow-[0_16px_40px_-16px_rgba(0,0,0,0.7)]">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask Flopram AI…"
            className="flex-1 min-w-0 bg-transparent text-sm text-white placeholder:text-white/30 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!input.trim()}
            aria-label="Ask"
            className="w-9 h-9 rounded-full bg-gradient-to-br from-[#2f7bff] to-[#0ea5e9] text-white flex items-center justify-center hover:brightness-110 active:scale-95 transition-all disabled:opacity-40 flex-shrink-0"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
