"use client";

import { useState, useRef, useEffect } from "react";
import { Send, Mic, X, Pencil, Plus, Paperclip, Smile, Eye, Sparkles, BarChart3, CircleDollarSign } from "lucide-react";
import AttachmentMenu from "./AttachmentMenu";
import type { AttachmentKind } from "./attachments";
import { BUSINESS_INQUIRIES, applyInquiryDraft } from "@/lib/business";
import { Message } from "@/lib/types";
import { messagesApi, paymentsApi } from "@/lib/api";
import MemberPicker from "./MemberPicker";
import ToneShifter from "./ToneShifter";
import StickerPicker from "./StickerPicker";
import GifPicker from "./GifPicker";
import SchedulePicker from "./SchedulePicker";
import AttachSheet from "./mobile/AttachSheet";
import { pushHardwareBackHandler } from "@/lib/hardwareBack";
import { useDeviceContext } from "@/context/DeviceContext";
import { useToast } from "./ToastProvider";

const EMOJI_GRID = [
  "😀","😂","😍","🥺","😎","🤔","👍","❤️",
  "🔥","🎉","😢","🙏","👋","💪","👏","🙌",
  "💀","🤣","😘","😊","🥰","😤","🫡","🤝",
  "✨","💯","🚀","🤡","😴","🤯","🥳","🎶",
];

interface MessageInputProps {
  onSendText: (text: string, opts?: { viewOnce?: boolean }) => void;
  onSendFile: (file: File, opts?: { viewOnce?: boolean }) => void;
  onTyping: () => void;
  onStopTyping: () => void;
  onSendVoice?: (blob: Blob) => void;
  onSendLocation?: () => void;
  onSendContact?: () => void;
  onPaymentSent?: (message: Message) => void;
  replyTo?: Message | null;
  onCancelReply?: () => void;
  disabled?: boolean;
  initialText?: string;
  editing?: boolean;
  onCancelEdit?: () => void;
  currentUserId?: string;
  members?: { id: string; username: string; avatar: string | null }[];
  chatId?: string;
  /** Trusted business name for this conversation (Stage 8). When set,
   *  quick inquiry starters appear above the composer as editable drafts. */
  businessName?: string | null;
}

export default function MessageInput({
  onSendText, onSendFile, onTyping, onStopTyping,
  onSendVoice, onSendLocation, onSendContact,
  onPaymentSent,
  replyTo, onCancelReply, disabled, initialText, editing, onCancelEdit, currentUserId, members, chatId,
  businessName,
}: MessageInputProps) {
  const [text, setText] = useState(initialText || "");
  const [pendingAttachment, setPendingAttachment] = useState<File | null>(null);
  const [attachmentPreviewUrl, setAttachmentPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (initialText !== undefined) setText(initialText);
  }, [initialText]);

  useEffect(() => {
    if (!editing) setText("");
  }, [editing]);
  const [showEmoji, setShowEmoji] = useState(false);
  const [emojiTab, setEmojiTab] = useState<"emoji" | "gifs" | "stickers">("emoji");
  const [showAttach, setShowAttach] = useState(false);
  const [showSheet, setShowSheet] = useState(false);
  const { isMobile } = useDeviceContext();
  const { addToast } = useToast();
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [waveformHeights, setWaveformHeights] = useState<number[]>(() => Array(28).fill(12));
  const [recordError, setRecordError] = useState<string | null>(null);
  const typingTimeout = useRef<NodeJS.Timeout | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [fileAccept, setFileAccept] = useState("image/*,video/*,audio/*,.pdf,.zip,.txt");
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const emojiRef = useRef<HTMLDivElement>(null);
  const attachRef = useRef<HTMLDivElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingInterval = useRef<NodeJS.Timeout | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordingCancelledRef = useRef(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const waveformFrameRef = useRef<number | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdTriggeredRef = useRef(false);
  const releaseAfterStartRef = useRef(false);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [showMentions, setShowMentions] = useState(false);
  const [showTone, setShowTone] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);
  const [showPoll, setShowPoll] = useState(false);
  const [showPayment, setShowPayment] = useState(false);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState<string[]>(["", ""]);
  const [pollSaving, setPollSaving] = useState(false);
  const [payAmount, setPayAmount] = useState("");
  const [payNote, setPayNote] = useState("");
  const [paySaving, setPaySaving] = useState(false);
  const [viewOnce, setViewOnce] = useState(false);

  // Native back closes the attachment sheet first (shell dispatcher).
  useEffect(() => {
    if (!showSheet) return;
    return pushHardwareBackHandler(() => setShowSheet(false));
  }, [showSheet]);

  useEffect(() => {
    const composer = composerRef.current;
    if (!composer) return;
    composer.style.height = "0px";
    composer.style.height = `${Math.min(composer.scrollHeight, 128)}px`;
  }, [text]);

  useEffect(() => () => {
    if (attachmentPreviewUrl) URL.revokeObjectURL(attachmentPreviewUrl);
  }, [attachmentPreviewUrl]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setText(val);
    onTyping();
    if (typingTimeout.current) clearTimeout(typingTimeout.current);
    typingTimeout.current = setTimeout(() => onStopTyping(), 2000);

    const cursorPos = e.target.selectionStart || 0;
    const beforeCursor = val.slice(0, cursorPos);
    const atMatch = beforeCursor.match(/@(\w*)$/);
    if (atMatch && members && members.length > 0) {
      setMentionQuery(atMatch[1]);
      setShowMentions(true);
    } else {
      setShowMentions(false);
      setMentionQuery(null);
    }
  };

  const handleMentionSelect = (username: string) => {
    const cursorPos = composerRef.current?.selectionStart || text.length;
    const beforeCursor = text.slice(0, cursorPos);
    const afterCursor = text.slice(cursorPos);
    const beforeAt = beforeCursor.replace(/@\w*$/, "");
    const newText = `${beforeAt}@${username} ${afterCursor}`;
    setText(newText);
    setShowMentions(false);
    setMentionQuery(null);
  };

  const submitText = () => {
    if (!text.trim()) return;
    onSendText(text.trim(), viewOnce ? { viewOnce: true } : undefined);
    if (viewOnce) setViewOnce(false);
    setText("");
    onStopTyping();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitText();
  };

  const handleComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitText();
    }
  };

  const clearPendingAttachment = () => {
    setPendingAttachment(null);
    setAttachmentPreviewUrl(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setPendingAttachment(file);
      setAttachmentPreviewUrl(file.type.startsWith("image/") ? URL.createObjectURL(file) : null);
    }
    e.target.value = "";
    setShowAttach(false);
    setShowSheet(false);
  };

  const openPicker = (accept: string) => {
    setFileAccept(accept);
    // Wait a tick so the accept attribute applies before opening.
    setTimeout(() => fileInputRef.current?.click(), 0);
  };

  const handleAttachmentPick = (kind: AttachmentKind) => {
    setShowAttach(false);
    setShowSheet(false);
    switch (kind) {
      case "photo":
        openPicker("image/*");
        break;
      case "video":
        openPicker("video/*");
        break;
      case "file":
        openPicker("image/*,video/*,audio/*,.pdf,.zip,.txt,.doc,.docx,.xls,.xlsx,.ppt,.pptx");
        break;
      case "location":
        onSendLocation?.();
        break;
      case "poll":
        setShowPoll(true);
        break;
      case "payment":
        setShowPayment(true);
        break;
      case "viewonce":
        setViewOnce((v) => !v);
        break;
      case "schedule":
        setShowSchedule(true);
        break;
    }
  };

  const handleCreatePoll = async () => {
    if (!chatId) return;
    const valid = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!pollQuestion.trim() || valid.length < 2) return;
    setPollSaving(true);
    try {
      await messagesApi.createPoll(chatId, pollQuestion.trim(), valid);
      setPollQuestion("");
      setPollOptions(["", ""]);
      setShowPoll(false);
      addToast("Poll created", "Members can vote from the conversation.");
    } catch (e: any) {
      addToast("Poll failed", e?.message || "Could not create the poll.");
    } finally {
      setPollSaving(false);
    }
  };

  const handleSendPayment = async () => {
    const amount = parseFloat(payAmount);
    if (!amount || amount <= 0) {
      addToast("Invalid amount", "Enter an amount greater than zero.");
      return;
    }
    const recipient = (members || []).find((m) => m.id !== currentUserId);
    if (!recipient) {
      addToast("No recipient", "This chat has no one to pay.");
      return;
    }
    setPaySaving(true);
    try {
      const res: any = await paymentsApi.send({
        toUserId: recipient.id,
        amount,
        note: payNote.trim() || undefined,
        chatId,
      });
      setPayAmount("");
      setPayNote("");
      setShowPayment(false);
      if (res?.message) onPaymentSent?.(res.message);
      else addToast("Payment sent", `$${amount.toFixed(2)} sent to ${recipient.username}.`);
    } catch (e: any) {
      addToast("Payment failed", e?.message || "Could not send the payment.");
    } finally {
      setPaySaving(false);
    }
  };

  const startRecording = async () => {
    setRecordError(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        const isHttps = window.location.protocol === "https:";
        const isLocalhost = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
        if (!isHttps && !isLocalhost) {
          setRecordError("Voice notes require HTTPS. Please use HTTPS or record from localhost.");
          return;
        }
        setRecordError("Microphone not available in this browser.");
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      try {
        const AudioContextConstructor = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioContextConstructor) {
          const audioContext: AudioContext = new AudioContextConstructor();
          const analyser = audioContext.createAnalyser();
          analyser.fftSize = 64;
          audioContext.createMediaStreamSource(stream).connect(analyser);
          audioContextRef.current = audioContext;
          analyserRef.current = analyser;
          const bins = new Uint8Array(analyser.frequencyBinCount);
          const sampleWaveform = () => {
            analyser.getByteFrequencyData(bins);
            setWaveformHeights(Array.from({ length: 28 }, (_, index) => {
              const value = bins[Math.min(bins.length - 1, Math.floor(index * bins.length / 28))] || 0;
              return Math.max(8, Math.min(96, 10 + Math.round((value / 255) * 86)));
            }));
            waveformFrameRef.current = requestAnimationFrame(sampleWaveform);
          };
          sampleWaveform();
        }
      } catch { /* Recording still works if waveform analysis is unavailable. */ }
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/ogg;codecs=opus")
        ? "audio/ogg;codecs=opus"
        : "";
      const options: MediaRecorderOptions = mimeType ? { mimeType } : {};
      const mr = new MediaRecorder(stream, options);
      recordingCancelledRef.current = false;
      chunksRef.current = [];
      mr.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeType || "audio/webm" });
        if (!recordingCancelledRef.current && blob.size > 0) onSendVoice?.(blob);
        chunksRef.current = [];
        stream.getTracks().forEach((t) => t.stop());
        if (waveformFrameRef.current !== null) cancelAnimationFrame(waveformFrameRef.current);
        waveformFrameRef.current = null;
        analyserRef.current = null;
        void audioContextRef.current?.close().catch(() => {});
        audioContextRef.current = null;
        setWaveformHeights(Array(28).fill(12));
      };
      mr.start();
      mediaRecorderRef.current = mr;
      setIsRecording(true);
      setRecordingTime(0);
      recordingInterval.current = setInterval(() => setRecordingTime((t) => t + 1), 1000);
    } catch (err: any) {
      console.error("Failed to start recording:", err);
      if (err?.name === "NotAllowedError" || err?.name === "NotFoundError") {
        const isHttps = window.location.protocol === "https:";
        const isLocalhost = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
        if (!isHttps && !isLocalhost) {
          setRecordError("Microphone access requires HTTPS. Voice notes unavailable on HTTP.");
        } else {
          setRecordError("Microphone permission denied. Please allow microphone access.");
        }
      } else {
        setRecordError("Could not start recording. Try again.");
      }
    }
  };

  const stopRecording = () => {
    mediaRecorderRef.current?.stop();
    setIsRecording(false);
    if (recordingInterval.current) clearInterval(recordingInterval.current);
  };

  const cancelRecording = () => {
    recordingCancelledRef.current = true;
    try { mediaRecorderRef.current?.stop(); } catch {}
    if (waveformFrameRef.current !== null) cancelAnimationFrame(waveformFrameRef.current);
    waveformFrameRef.current = null;
    analyserRef.current = null;
    void audioContextRef.current?.close().catch(() => {});
    audioContextRef.current = null;
    setWaveformHeights(Array(28).fill(12));
    setIsRecording(false);
    chunksRef.current = [];
    if (recordingInterval.current) clearInterval(recordingInterval.current);
  };

  useEffect(() => {
    return () => {
      if (recordingInterval.current) clearInterval(recordingInterval.current);
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      if (waveformFrameRef.current !== null) cancelAnimationFrame(waveformFrameRef.current);
      void audioContextRef.current?.close().catch(() => {});
    };
  }, []);

  // NOTE: no keyboard spacer here. #app-root is already resized to the
  // visual viewport (see layout.tsx), so extra bottom padding would
  // double-count the keyboard and push the composer off-screen.

  useEffect(() => {
    const handleInteraction = (e: Event) => {
      const target = e.target as Node;
      if (emojiRef.current && !emojiRef.current.contains(target)) setShowEmoji(false);
      if (attachRef.current && !attachRef.current.contains(target)) setShowAttach(false);
    };
    document.addEventListener("mousedown", handleInteraction);
    document.addEventListener("touchstart", handleInteraction);
    return () => {
      document.removeEventListener("mousedown", handleInteraction);
      document.removeEventListener("touchstart", handleInteraction);
    };
  }, []);

  const formatTime = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, "0")}`;

  if (isRecording) {
    return (
      <div className="px-3 pb-3 pt-1 safe-area-bottom">
        <div className="rounded-[28px] border border-white/10 bg-[#0d1324]/80 backdrop-blur-2xl shadow-[0_16px_40px_-16px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.07)] p-2 pl-3 flex items-center gap-2">
          <button onClick={cancelRecording} className="px-3 py-2 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/15 text-xs font-medium active:scale-[0.98] transition-all flex-shrink-0">Cancel</button>
          <div className="flex-1 flex items-center gap-2 min-w-0">
            <div className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse flex-shrink-0" />
            <div className="flex-1 h-7 flex items-center gap-0.5 overflow-hidden" aria-label="Recording waveform">
              {waveformHeights.map((height, index) => <i key={index} className="w-1 rounded-full bg-red-400/90 transition-[height] duration-75" style={{ height: `${height}%` }} />)}
            </div>
            <span className="text-white/70 text-xs font-mono tabular-nums flex-shrink-0">{formatTime(recordingTime)}</span>
          </div>
          <button onClick={stopRecording} aria-label="Send voice note" className="w-10 h-10 bg-gradient-to-br from-[#3b86ff] to-[#1e4fc4] text-white rounded-full hover:brightness-110 active:scale-[0.96] transition-all flex items-center justify-center flex-shrink-0">
            <Send className="w-5 h-5" />
          </button>
        </div>
      </div>
    );
  }

  const isReplyOwn = replyTo?.sender?.id === currentUserId;
  const hasText = text.trim().length > 0;

  return (
    <div className="px-3 pb-3 pt-1 relative safe-area-bottom">
      {recordError && (
        <div className="mb-2 px-3 py-2 bg-red-500/10 border border-red-500/20 rounded-2xl flex items-center justify-between backdrop-blur-xl">
          <span className="text-red-400 text-xs">{recordError}</span>
          <button onClick={() => setRecordError(null)} aria-label="Dismiss error" className="text-red-400 hover:text-red-300 ml-2">
            <X className="w-3 h-3" />
          </button>
        </div>
      )}
      {replyTo && (
        <div
          key="reply-preview"
          className="mb-2 px-3 py-2 bg-[#0d1324]/80 backdrop-blur-xl rounded-2xl border border-white/10 flex items-center justify-between animate-slideIn border-l-[3px]"
          style={{ borderLeftColor: isReplyOwn ? "#3b86ff" : "#8b5cf6" }}
        >
          <div className="min-w-0 flex-1">
            <p className={`text-xs font-semibold ${isReplyOwn ? "text-[#8db4ff]" : "text-violet-300"}`}>
              {isReplyOwn ? "You" : (replyTo.sender?.username || "Unknown")}
            </p>
            <p className="text-xs text-white/50 truncate max-w-[240px]">
              {replyTo.text || "Media"}
            </p>
          </div>
          <button onClick={onCancelReply} aria-label="Cancel reply" className="text-white/40 hover:text-white ml-2 p-1 rounded-full hover:bg-white/10 transition-colors flex-shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {editing && (
        <div className="mb-2 px-3 py-2 bg-amber-500/[0.07] border border-amber-500/20 rounded-2xl flex items-center justify-between backdrop-blur-xl">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Pencil className="w-4 h-4 text-amber-300 flex-shrink-0" />
            <span className="text-amber-200/90 text-xs font-medium">Editing message</span>
          </div>
          <button onClick={onCancelEdit} aria-label="Cancel edit" className="text-white/40 hover:text-white p-1 rounded-full hover:bg-white/10 transition-colors flex-shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {pendingAttachment && (
        <div className="mb-2 flex items-center gap-3 rounded-2xl border border-white/10 bg-[#0d1324]/80 p-2 backdrop-blur-xl animate-slideIn">
          {attachmentPreviewUrl ? (
            <img src={attachmentPreviewUrl} alt="Attachment preview" className="h-14 w-14 rounded-xl object-cover border border-white/10" />
          ) : (
            <div className="h-14 w-14 rounded-xl bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/50 flex-shrink-0">
              <Paperclip className="w-6 h-6" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm text-white truncate">{pendingAttachment.name}</p>
            <p className="text-xs text-white/40">{pendingAttachment.type.startsWith("image/") ? "Photo" : pendingAttachment.type.startsWith("video/") ? "Video" : pendingAttachment.type || "Document"} · {(pendingAttachment.size / 1024 / 1024).toFixed(pendingAttachment.size >= 1024 * 1024 ? 1 : 2)} MB{viewOnce ? " · view-once" : ""}</p>
          </div>
          <button type="button" onClick={clearPendingAttachment} aria-label="Remove attachment" className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/50 hover:text-white hover:bg-white/10 active:scale-[0.96] transition-all" title="Remove attachment">
            <X className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => { onSendFile(pendingAttachment, viewOnce ? { viewOnce: true } : undefined); if (viewOnce) setViewOnce(false); clearPendingAttachment(); }} aria-label="Send attachment" className="w-8 h-8 rounded-full bg-gradient-to-br from-[#3b86ff] to-[#1e4fc4] text-white flex items-center justify-center hover:brightness-110 active:scale-[0.96] transition-all" title="Send attachment">
            <Send className="w-4 h-4" />
          </button>
        </div>
      )}
      {viewOnce && !pendingAttachment && (
        <button
          type="button"
          onClick={() => setViewOnce(false)}
          className="mb-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[11px] font-medium backdrop-blur-xl"
        >
          <Eye className="w-3.5 h-3.5" /> View-once on — next message disappears after viewing <X className="w-3 h-3" />
        </button>
      )}

      {/* Emoji + stickers popover (tone rewrite lives here so the capsule keeps 5 controls) */}
      {showEmoji && (
        <div
          ref={emojiRef}
          className="absolute bottom-full left-3 mb-2 bg-[#0d1324]/95 border border-white/10 rounded-3xl p-3 shadow-2xl backdrop-blur-2xl z-50 w-80 max-w-[calc(100vw-2rem)] animate-pop-in"
        >
          <div className="flex items-center gap-1 mb-2 p-1 rounded-full bg-white/[0.04] border border-white/[0.06]">
            {(["emoji", "gifs", "stickers"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setEmojiTab(t)}
                className={`flex-1 py-1.5 rounded-full text-xs font-medium capitalize transition-colors ${emojiTab === t ? "bg-white/10 text-white" : "text-white/40 hover:text-white/70"}`}
              >
                {t}
              </button>
            ))}
            {hasText && (
              <button
                onClick={() => setShowTone(true)}
                title="Rewrite tone with AI"
                className="w-8 h-8 rounded-full flex items-center justify-center text-violet-300 hover:bg-white/10 transition-colors flex-shrink-0"
              >
                <Sparkles className="w-4 h-4" />
              </button>
            )}
          </div>
          {emojiTab === "emoji" ? (
            <div className="grid grid-cols-8 gap-1">
              {EMOJI_GRID.map((emoji) => (
                <button
                  key={emoji}
                  onClick={() => {
                    setText((prev) => prev + emoji);
                    composerRef.current?.focus();
                  }}
                  className="text-xl hover:bg-white/[0.08] rounded-xl p-1 transition-all hover:scale-110 active:scale-95"
                >
                  {emoji}
                </button>
              ))}
            </div>
          ) : emojiTab === "gifs" ? (
            <GifPicker onSelect={(url) => {
              (async () => {
                try {
                  const res = await fetch(url);
                  const blob = await res.blob();
                  const ext = (blob.type.split("/")[1] || "gif").split(";")[0];
                  onSendFile(new File([blob], `flopram-gif.${ext}`, { type: blob.type || "image/gif" }), viewOnce ? { viewOnce: true } : undefined);
                  if (viewOnce) setViewOnce(false);
                } catch {
                  addToast("GIF failed", "Could not send that GIF.");
                } finally {
                  if (url.startsWith("blob:")) URL.revokeObjectURL(url);
                  setShowEmoji(false);
                }
              })();
            }} onClose={() => setShowEmoji(false)} />
          ) : (
            <StickerPicker onSelect={(url) => {
              (async () => {
                try {
                  const res = await fetch(url);
                  const blob = await res.blob();
                  const ext = (blob.type.split("/")[1] || "webp").split(";")[0];
                  onSendFile(new File([blob], `flopram-sticker.${ext}`, { type: blob.type || "image/webp" }), viewOnce ? { viewOnce: true } : undefined);
                  if (viewOnce) setViewOnce(false);
                } catch {
                  addToast("Sticker failed", "Could not send that sticker.");
                } finally {
                  if (url.startsWith("blob:")) URL.revokeObjectURL(url);
                  setShowEmoji(false);
                }
              })();
            }} onClose={() => setShowEmoji(false)} />
          )}
        </div>
      )}

      {showAttach && !isMobile && (
        <AttachmentMenu
          ref={attachRef}
          viewOnceActive={viewOnce}
          onSelect={handleAttachmentPick}
          onDocument={() => { openPicker("image/*,video/*,audio/*,.pdf,.zip,.txt"); setShowAttach(false); }}
          onLocation={onSendLocation ? () => { onSendLocation(); setShowAttach(false); } : undefined}
          onContact={onSendContact ? () => { onSendContact(); setShowAttach(false); } : undefined}
          onCamera={() => { cameraInputRef.current?.click(); setShowAttach(false); }}
          onPlugins={() => { addToast("Plugins", "Flopram plugin connections are not available in this build yet."); setShowAttach(false); }}
          onThinkHarder={() => { setShowAttach(false); if (hasText) setShowTone(true); else addToast("Think harder", "Write a message first, then ask Flopram AI to improve it."); }}
        />
      )}

      {showSchedule && chatId && (
        <SchedulePicker
          chatId={chatId}
          onClose={() => setShowSchedule(false)}
          onScheduled={() => {}}
        />
      )}

      {/* Poll creator */}
      {showPoll && (
        <div className="absolute bottom-full left-3 right-3 sm:right-auto sm:w-[320px] mb-2 rounded-3xl border border-white/10 bg-[#0d1324]/95 backdrop-blur-2xl shadow-2xl p-4 z-50 animate-pop-in">
          <div className="flex items-center gap-2 mb-3">
            <span className="w-8 h-8 rounded-full bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center flex-shrink-0">
              <BarChart3 className="w-4 h-4 text-white" />
            </span>
            <p className="text-white text-sm font-semibold">New poll</p>
            <button onClick={() => setShowPoll(false)} aria-label="Close poll creator" className="ml-auto text-white/40 hover:text-white"><X className="w-4 h-4" /></button>
          </div>
          <input
            value={pollQuestion}
            onChange={(e) => setPollQuestion(e.target.value)}
            placeholder="Ask a question…"
            maxLength={140}
            className="w-full px-3 py-2.5 bg-white/[0.05] border border-white/10 rounded-xl text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-[#2f7bff]/60 mb-2"
          />
          {pollOptions.map((opt, i) => (
            <input
              key={i}
              value={opt}
              onChange={(e) => {
                const next = [...pollOptions];
                next[i] = e.target.value;
                setPollOptions(next);
              }}
              placeholder={`Option ${i + 1}`}
              maxLength={60}
              className="w-full px-3 py-2 bg-white/[0.05] border border-white/10 rounded-xl text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-[#2f7bff]/60 mb-1.5"
            />
          ))}
          <div className="flex items-center gap-2 mt-2">
            {pollOptions.length < 6 && (
              <button onClick={() => setPollOptions((p) => [...p, ""])} className="text-[#8db4ff] text-xs font-medium hover:text-white">+ Add option</button>
            )}
            <span className="flex-1" />
            <button onClick={() => setShowPoll(false)} className="px-3 py-2 text-xs text-white/50 hover:text-white">Cancel</button>
            <button
              onClick={handleCreatePoll}
              disabled={pollSaving || !pollQuestion.trim() || pollOptions.filter((o) => o.trim()).length < 2}
              className="px-4 py-2 rounded-full bg-gradient-to-br from-[#3b86ff] to-[#1e4fc4] text-white text-xs font-semibold hover:brightness-110 disabled:opacity-40"
            >
              {pollSaving ? "Creating…" : "Create"}
            </button>
          </div>
        </div>
      )}

      {/* Payment sender */}
      {showPayment && (
        <div className="absolute bottom-full left-3 right-3 sm:right-auto sm:w-[320px] mb-2 rounded-3xl border border-amber-500/20 bg-[#0d1324]/95 backdrop-blur-2xl shadow-2xl p-4 z-50 animate-pop-in">
          <div className="flex items-center gap-2 mb-3">
            <span className="w-8 h-8 rounded-full bg-gradient-to-br from-yellow-500 to-amber-600 flex items-center justify-center flex-shrink-0">
              <CircleDollarSign className="w-4 h-4 text-white" />
            </span>
            <div className="min-w-0">
              <p className="text-white text-sm font-semibold leading-none">Send payment</p>
              <p className="text-white/40 text-[11px] mt-1 truncate">
                To {(members || []).find((m) => m.id !== currentUserId)?.username || "recipient"}
              </p>
            </div>
            <button onClick={() => setShowPayment(false)} aria-label="Close payment" className="ml-auto text-white/40 hover:text-white"><X className="w-4 h-4" /></button>
          </div>
          <div className="flex items-center gap-2 mb-2">
            <span className="text-white/50 text-lg font-semibold">$</span>
            <input
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value.replace(/[^0-9.]/g, ""))}
              placeholder="0.00"
              inputMode="decimal"
              className="flex-1 min-w-0 px-3 py-2.5 bg-white/[0.05] border border-white/10 rounded-xl text-lg font-semibold text-white placeholder:text-white/25 focus:outline-none focus:border-amber-400/60 tabular-nums"
            />
          </div>
          <input
            value={payNote}
            onChange={(e) => setPayNote(e.target.value)}
            placeholder="Note (optional)"
            maxLength={120}
            className="w-full px-3 py-2 bg-white/[0.05] border border-white/10 rounded-xl text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-amber-400/60 mb-3"
          />
          <div className="flex items-center gap-2">
            <span className="flex-1" />
            <button onClick={() => setShowPayment(false)} className="px-3 py-2 text-xs text-white/50 hover:text-white">Cancel</button>
            <button
              onClick={handleSendPayment}
              disabled={paySaving || !parseFloat(payAmount)}
              className="px-5 py-2 rounded-full bg-gradient-to-br from-amber-500 to-orange-600 text-white text-xs font-semibold hover:brightness-110 disabled:opacity-40"
            >
              {paySaving ? "Sending…" : "Send"}
            </button>
          </div>
        </div>
      )}

      {isMobile && showSheet && (
        <AttachSheet
          viewOnce={viewOnce}
          onPick={handleAttachmentPick}
          onClose={() => setShowSheet(false)}
          onDocument={() => { openPicker("image/*,video/*,audio/*,.pdf,.zip,.txt"); setShowSheet(false); }}
          onLocation={onSendLocation ? () => { onSendLocation(); setShowSheet(false); } : undefined}
          onContact={onSendContact ? () => { onSendContact(); setShowSheet(false); } : undefined}
          onSchedule={chatId ? () => { setShowSchedule(true); setShowSheet(false); } : undefined}
          onToggleViewOnce={() => { setViewOnce((v) => !v); }}
          onCamera={() => { cameraInputRef.current?.click(); setShowSheet(false); }}
          onPlugins={() => { addToast("Plugins", "Flopram plugin connections are not available in this build yet."); setShowSheet(false); }}
          onThinkHarder={() => { setShowSheet(false); if (hasText) setShowTone(true); else addToast("Think harder", "Write a message first, then ask Flopram AI to improve it."); }}
        />
      )}

      {/* Business inquiry starters: editable drafts, sent as normal messages.
          Hidden while the emoji/sticker panel is open so the two never
          compete for the same space above the composer. */}
      {businessName && !disabled && !isRecording && !showEmoji && (
        <div
          className="flex gap-1.5 overflow-x-auto pb-2 -mx-1 px-1"
          role="group"
          aria-label={`Ask ${businessName}`}
        >
          {BUSINESS_INQUIRIES.map((inq) => (
            <button
              key={inq.id}
              type="button"
              onClick={() => {
                setText((t) => applyInquiryDraft(t, inq.draft));
                composerRef.current?.focus();
              }}
              aria-label={`Ask about ${inq.label.toLowerCase()}`}
              className="h-8 px-3 rounded-full text-[13px] font-medium whitespace-nowrap flex-shrink-0 bg-white/[0.04] border border-white/[0.08] text-white/70 hover:text-white hover:bg-white/[0.08] active:scale-95 transition-all"
            >
              {inq.label}
            </button>
          ))}
        </div>
      )}

      {/* Floating glass capsule: attachment · text · emoji · voice/send */}
      <form onSubmit={handleSubmit} className="relative rounded-[28px] border border-white/10 bg-[#0d1324]/80 backdrop-blur-2xl shadow-[0_16px_40px_-16px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.07)] p-1.5 flex items-end gap-1">
        {showMentions && mentionQuery !== null && members && (
          <MemberPicker
            members={members}
            onSelect={handleMentionSelect}
            query={mentionQuery}
            onClose={() => { setShowMentions(false); setMentionQuery(null); }}
          />
        )}
        {showTone && hasText && (
          <div className="absolute bottom-full left-0 mb-2 z-50">
            <ToneShifter
              text={text}
              onShifted={(newText) => { setText(newText); setShowTone(false); }}
              onClose={() => setShowTone(false)}
            />
          </div>
        )}
        <button
          type="button"
          onClick={() => (isMobile ? setShowSheet(true) : setShowAttach(!showAttach))}
          aria-label="Attachments, emoji and more"
          className={`w-10 h-10 rounded-full flex items-center justify-center transition-all active:scale-[0.96] flex-shrink-0 ${showAttach || showSheet ? "bg-white text-black" : "text-white/55 hover:text-white hover:bg-white/[0.07]"}`}
        >
          <Plus className="w-5 h-5" />
        </button>

        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileChange}
          className="hidden"
          accept={fileAccept}
        />
        <input
          type="file"
          ref={cameraInputRef}
          onChange={handleFileChange}
          className="hidden"
          accept="image/*"
          capture="environment"
        />

        <textarea
          ref={composerRef}
          value={text}
          onChange={handleChange}
          onKeyDown={handleComposerKeyDown}
          placeholder={disabled ? "Only admins can post" : "Message…"}
          disabled={disabled}
          rows={1}
          className="flex-1 min-h-[40px] max-h-32 resize-none overflow-y-auto px-3 py-2.5 bg-transparent text-white placeholder:text-white/30 focus:outline-none text-base leading-5 disabled:opacity-50"
        />

        <button
          type="button"
          onClick={() => { setEmojiTab("emoji"); setShowEmoji(!showEmoji); }}
          aria-label="Open emoji picker"
          className={`w-10 h-10 rounded-full flex items-center justify-center transition-all active:scale-[0.96] flex-shrink-0 ${showEmoji ? "bg-white/[0.12] text-white" : "text-white/55 hover:text-white hover:bg-white/[0.07]"}`}
        >
          <Smile className="w-5 h-5" />
        </button>

        {hasText || pendingAttachment ? (
          <button
            type="submit"
            aria-label={editing ? "Save edit" : "Send message"}
            className="w-10 h-10 bg-gradient-to-br from-[#3b86ff] to-[#1e4fc4] text-white rounded-full hover:brightness-110 active:scale-[0.96] transition-all flex items-center justify-center shadow-[0_8px_20px_-8px_rgba(47,123,255,0.7)] flex-shrink-0"
          >
            <Send className="w-[18px] h-[18px]" />
          </button>
        ) : (
          <button
            type="button"
            onPointerDown={(event) => {
              if (event.pointerType === "mouse" && event.button !== 0) return;
              holdTriggeredRef.current = false;
              releaseAfterStartRef.current = false;
              if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
              holdTimerRef.current = setTimeout(() => {
                holdTriggeredRef.current = true;
                void startRecording().then(() => {
                  if (releaseAfterStartRef.current) stopRecording();
                });
              }, 450);
            }}
            onPointerUp={() => {
              if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
              holdTimerRef.current = null;
              if (holdTriggeredRef.current) {
                releaseAfterStartRef.current = true;
                if (isRecording) stopRecording();
              } else {
                void startRecording();
              }
            }}
            onPointerCancel={() => {
              if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
              holdTimerRef.current = null;
              if (holdTriggeredRef.current) {
                releaseAfterStartRef.current = true;
                if (isRecording) stopRecording();
              }
            }}
            onClick={(event) => event.preventDefault()}
            aria-label="Tap to start recording; tap again to send, or hold and release to send"
            className="w-10 h-10 bg-gradient-to-br from-[#3b86ff] to-[#1e4fc4] text-white rounded-full hover:brightness-110 active:scale-[0.96] transition-all flex items-center justify-center shadow-[0_8px_20px_-8px_rgba(47,123,255,0.7)] flex-shrink-0 touch-none"
          >
            <Mic className="w-[18px] h-[18px]" />
          </button>
        )}
      </form>
    </div>
  );
}
