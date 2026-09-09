"use client";

import { useState, useRef, useEffect } from "react";
import { Send, Mic, X, Pencil, Paperclip, Plus, Smile, Eye, Video, Sticker, CalendarClock, Sparkles, Square, FileText } from "lucide-react";
import AttachmentMenu from "./AttachmentMenu";
import { Message, User } from "@/lib/types";
import MemberPicker from "./MemberPicker";
import ToneShifter from "./ToneShifter";
import StickerPicker from "./StickerPicker";
import SchedulePicker from "./SchedulePicker";
import AttachSheet from "./mobile/AttachSheet";
import { useDeviceContext } from "@/context/DeviceContext";

const EMOJI_GRID = [
  "😀","😂","😍","🥺","😎","🤔","👍","❤️",
  "🔥","🎉","😢","🙏","👋","💪","👏","🙌",
  "💀","🤣","😘","😊","🥰","😤","🫡","🤝",
  "✨","💯","🚀","🤡","😴","🤯","🥳","🎶",
];

interface MessageInputProps {
  onSendText: (text: string) => void;
  onSendFile: (file: File) => void;
  onTyping: () => void;
  onStopTyping: () => void;
  onSendVoice?: (blob: Blob) => void;
  onSendLocation?: () => void;
  onSendContact?: () => void;
  replyTo?: Message | null;
  onCancelReply?: () => void;
  disabled?: boolean;
  initialText?: string;
  editing?: boolean;
  onCancelEdit?: () => void;
  currentUserId?: string;
  members?: { id: string; username: string; avatar: string | null }[];
  chatId?: string;
}

export default function MessageInput({
  onSendText, onSendFile, onTyping, onStopTyping,
  onSendVoice, onSendLocation, onSendContact,
  replyTo, onCancelReply, disabled, initialText, editing, onCancelEdit, currentUserId, members, chatId,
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
  const [showAttach, setShowAttach] = useState(false);
  const [showSheet, setShowSheet] = useState(false);
  const { isMobile } = useDeviceContext();
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [recordError, setRecordError] = useState<string | null>(null);
  const typingTimeout = useRef<NodeJS.Timeout | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const emojiRef = useRef<HTMLDivElement>(null);
  const attachRef = useRef<HTMLDivElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingInterval = useRef<NodeJS.Timeout | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [showMentions, setShowMentions] = useState(false);
  const [showTone, setShowTone] = useState(false);
  const [showSticker, setShowSticker] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);
  const [viewOnce, setViewOnce] = useState(false);
  const [isRecordingVideo, setIsRecordingVideo] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const videoRecorderRef = useRef<MediaRecorder | null>(null);
  const videoChunksRef = useRef<Blob[]>([]);
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);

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
    onSendText(text.trim());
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
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/ogg;codecs=opus")
        ? "audio/ogg;codecs=opus"
        : "";
      const options: MediaRecorderOptions = mimeType ? { mimeType } : {};
      const mr = new MediaRecorder(stream, options);
      chunksRef.current = [];
      mr.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeType || "audio/webm" });
        onSendVoice?.(blob);
        stream.getTracks().forEach((t) => t.stop());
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
    mediaRecorderRef.current?.stop();
    setIsRecording(false);
    chunksRef.current = [];
    if (recordingInterval.current) clearInterval(recordingInterval.current);
  };

  const startVideoRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 480 }, height: { ideal: 480 } }, audio: true });
      videoStreamRef.current = stream;
      if (videoPreviewRef.current) videoPreviewRef.current.srcObject = stream;
      const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
        ? "video/webm;codecs=vp9,opus"
        : "video/webm";
      const recorder = new MediaRecorder(stream, { mimeType });
      videoRecorderRef.current = recorder;
      videoChunksRef.current = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) videoChunksRef.current.push(e.data); };
      recorder.onstop = () => {
        const blob = new Blob(videoChunksRef.current, { type: mimeType });
        onSendFile(new File([blob], "video.webm", { type: mimeType }));
        stream.getTracks().forEach((t) => t.stop());
        videoStreamRef.current = null;
      };
      recorder.start();
      setIsRecordingVideo(true);
    } catch {
      alert("Camera access denied or not available.");
    }
  };

  const stopVideoRecording = () => {
    videoRecorderRef.current?.stop();
    setIsRecordingVideo(false);
  };

  const cancelVideoRecording = () => {
    videoRecorderRef.current?.stop();
    videoChunksRef.current = [];
    setIsRecordingVideo(false);
    videoStreamRef.current?.getTracks().forEach((t) => t.stop());
    videoStreamRef.current = null;
  };

  useEffect(() => {
    return () => {
      if (recordingInterval.current) clearInterval(recordingInterval.current);
    };
  }, []);

  useEffect(() => {
    const vp = window.visualViewport;
    if (vp) {
      const handleResize = () => {
        // Clamped for the same reason as ChatWindow: never shove layout
        // on viewports that disagree while no keyboard is open.
        const raw = window.innerHeight - vp.height;
        setKeyboardHeight(Math.min(Math.max(raw, 0), Math.floor(window.innerHeight * 0.5)));
      };
      vp.addEventListener("resize", handleResize);
      handleResize();
      return () => vp.removeEventListener("resize", handleResize);
    }
  }, []);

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
      <div className="border-t border-white/[0.06] bg-[#050508]/90 p-3 backdrop-blur-xl flex items-center gap-3">
        <button onClick={cancelRecording} className="px-3 py-2 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/15 text-xs font-medium active:scale-[0.98] transition-all">Cancel</button>
        <div className="flex-1 flex items-center gap-3 min-w-0">
          <div className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse flex-shrink-0" />
          <div className="flex-1 h-7 flex items-center gap-0.5 overflow-hidden" aria-label="Recording waveform">
            {Array.from({ length: 28 }, (_, index) => <i key={index} className="w-1 rounded-full bg-red-400/80 animate-pulse" style={{ height: `${20 + ((index * 19) % 70)}%`, animationDelay: `${(index % 7) * 90}ms` }} />)}
          </div>
          <span className="text-white/70 text-xs font-mono tabular-nums">{formatTime(recordingTime)}</span>
        </div>
        <button onClick={stopRecording} aria-label="Send voice note" className="w-10 h-10 bg-white text-black rounded-full hover:bg-white/90 active:scale-[0.96] transition-all flex items-center justify-center">
          <Send className="w-5 h-5" />
        </button>
      </div>
    );
  }

  if (isRecordingVideo) {
    return (
      <div className="border-t border-white/[0.06] p-3 bg-[#050508]/90 backdrop-blur-xl">
        <div className="flex items-center gap-3 mb-2">
          <button onClick={cancelVideoRecording} className="px-3 py-2 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/15 text-xs font-medium">Cancel</button>
          <div className="flex-1 flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-red-500 animate-pulse" />
            <span className="text-white text-sm">Recording video...</span>
          </div>
          <button onClick={stopVideoRecording} aria-label="Stop and send video" className="w-10 h-10 bg-red-500 text-white rounded-full hover:bg-red-400 active:scale-[0.96] transition-all flex items-center justify-center">
            <Square className="w-5 h-5" fill="currentColor" />
          </button>
        </div>
        <video ref={videoPreviewRef} autoPlay muted playsInline className="w-32 h-32 rounded-full object-cover mx-auto border-2 border-green-500" />
      </div>
    );
  }

  const isReplyOwn = replyTo?.sender?.id === currentUserId;

  return (
    <div className="border-t border-white/[0.06] p-3 bg-[#050508]/90 backdrop-blur-xl relative" style={{ paddingBottom: `${keyboardHeight}px` }}>
      {recordError && (
        <div className="mb-2 px-3 py-2 bg-red-900/30 border border-red-700/50 rounded-lg flex items-center justify-between">
          <span className="text-red-400 text-xs">{recordError}</span>
          <button onClick={() => setRecordError(null)} aria-label="Dismiss error" className="text-red-400 hover:text-red-300 ml-2">
            <X className="w-3 h-3" />
          </button>
        </div>
      )}
      {replyTo && (
        <div
          key="reply-preview"
          className={`mb-2 px-3 py-2 bg-gray-800 rounded-lg flex items-center justify-between animate-slideIn ${isReplyOwn ? "border-l-4 border-green-500" : "border-l-4 border-blue-500"}`}
        >
          <div className="min-w-0 flex-1">
            <p className={`text-xs font-bold ${isReplyOwn ? "text-green-400" : "text-blue-400"}`}>
              {isReplyOwn ? "You" : (replyTo.sender?.username || "Unknown")}
            </p>
            <p className="text-xs text-gray-400 truncate max-w-[240px]">
              {replyTo.text || "Media"}
            </p>
          </div>
          <button onClick={onCancelReply} aria-label="Cancel reply" className="text-gray-500 hover:text-white ml-2 p-1 rounded-full hover:bg-gray-700 transition-colors flex-shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {editing && (
        <div className="mb-2 px-3 py-2 bg-yellow-900/30 border border-yellow-700/50 rounded-lg flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Pencil className="w-4 h-4 text-yellow-400 flex-shrink-0" />
            <span className="text-yellow-400 text-xs font-medium">Editing message</span>
          </div>
          <button onClick={onCancelEdit} aria-label="Cancel edit" className="text-gray-500 hover:text-white p-1 rounded-full hover:bg-gray-700 transition-colors flex-shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {pendingAttachment && (
        <div className="mb-2 flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-2 backdrop-blur-xl animate-slideIn">
          {attachmentPreviewUrl ? (
            <img src={attachmentPreviewUrl} alt="Attachment preview" className="h-14 w-14 rounded-xl object-cover border border-white/10" />
          ) : (
            <div className="h-14 w-14 rounded-xl bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/50 flex-shrink-0">
              <FileText className="w-6 h-6" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm text-white truncate">{pendingAttachment.name}</p>
            <p className="text-xs text-white/40">{pendingAttachment.type.startsWith("image/") ? "Photo" : pendingAttachment.type || "Document"} · {(pendingAttachment.size / 1024 / 1024).toFixed(pendingAttachment.size >= 1024 * 1024 ? 1 : 2)} MB</p>
          </div>
          <button type="button" onClick={clearPendingAttachment} aria-label="Remove attachment" className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/50 hover:text-white hover:bg-white/10 active:scale-[0.96] transition-all" title="Remove attachment">
            <X className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => { onSendFile(pendingAttachment); clearPendingAttachment(); }} aria-label="Send attachment" className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center hover:bg-white/90 active:scale-[0.96] transition-all" title="Send attachment">
            <Send className="w-4 h-4" />
          </button>
        </div>
      )}
      {showEmoji && (
        <div
          ref={emojiRef}
          className="absolute bottom-20 left-4 bg-[#121217]/95 border border-white/10 rounded-2xl p-2 shadow-2xl backdrop-blur-xl z-50 grid grid-cols-8 gap-1 w-80 max-w-[calc(100vw-2rem)]"
        >
          {EMOJI_GRID.map((emoji) => (
            <button
              key={emoji}
              onClick={() => {
                setText((prev) => prev + emoji);
                setShowEmoji(false);
              }}
              className="text-xl hover:bg-white/[0.08] rounded-xl p-1 transition-all hover:scale-110 active:scale-95"
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      {showAttach && (
        <AttachmentMenu
          ref={attachRef}
          onDocument={() => { fileInputRef.current?.click(); setShowAttach(false); }}
          onLocation={onSendLocation ? () => { onSendLocation(); setShowAttach(false); } : undefined}
          onContact={onSendContact ? () => { onSendContact(); setShowAttach(false); } : undefined}
        />
      )}

      {showSticker && (
        <div className="mb-2">
          <StickerPicker onSelect={(url) => { onSendFile(new File([""], "sticker.webp", { type: "image/webp" })); setShowSticker(false); }} onClose={() => setShowSticker(false)} />
        </div>
      )}

      {showSchedule && chatId && (
        <SchedulePicker
          chatId={chatId}
          onClose={() => setShowSchedule(false)}
          onScheduled={() => {}}
        />
      )}

      {isMobile && viewOnce && (
        <button
          type="button"
          onClick={() => setViewOnce(false)}
          className="mb-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-medium"
        >
          <Eye className="w-3.5 h-3.5" /> View once on <X className="w-3 h-3" />
        </button>
      )}

      {isMobile && showSheet && (
        <AttachSheet
          onDocument={() => { fileInputRef.current?.click(); setShowSheet(false); }}
          onLocation={onSendLocation ? () => { onSendLocation(); setShowSheet(false); } : undefined}
          onContact={onSendContact ? () => { onSendContact(); setShowSheet(false); } : undefined}
          onEmoji={() => { setShowEmoji(true); setShowSheet(false); }}
          onStickers={() => { setShowSticker(true); setShowSheet(false); }}
          onSchedule={chatId ? () => { setShowSchedule(true); setShowSheet(false); } : undefined}
          viewOnce={viewOnce}
          onToggleViewOnce={() => { setViewOnce((v) => !v); setShowSheet(false); }}
          onVideoNote={() => { startVideoRecording(); setShowSheet(false); }}
          onClose={() => setShowSheet(false)}
        />
      )}

      <form onSubmit={handleSubmit} className="flex items-end gap-1.5 relative">
        {showMentions && mentionQuery !== null && members && (
          <MemberPicker
            members={members}
            onSelect={handleMentionSelect}
            query={mentionQuery}
            onClose={() => { setShowMentions(false); setMentionQuery(null); }}
          />
        )}
        {showTone && text.trim() && (
          <div className="absolute bottom-full left-0 mb-2 z-50">
            <ToneShifter
              text={text}
              onShifted={(newText) => { setText(newText); setShowTone(false); }}
              onClose={() => setShowTone(false)}
            />
          </div>
        )}
        {isMobile ? (
          <button
            type="button"
            onClick={() => setShowSheet(true)}
            aria-label="Attachments, emoji and more"
            className="w-10 h-10 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/[0.06] active:scale-[0.96] transition-all flex-shrink-0"
          >
            <Plus className="w-6 h-6" />
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setShowEmoji(!showEmoji)}
              aria-label="Open emoji picker"
              className="w-9 h-9 rounded-full flex items-center justify-center text-white/45 hover:text-white hover:bg-white/[0.06] active:scale-[0.96] transition-all"
            >
              <Smile className="w-6 h-6" />
            </button>

            {text.trim() && (
              <button
                type="button"
                onClick={() => setShowTone(!showTone)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-white/45 hover:text-white hover:bg-white/[0.06] active:scale-[0.96] transition-all"
                title="Tone Shift"
              >
                <Sparkles className="w-5 h-5" />
              </button>
            )}

            <button type="button" onClick={() => setShowSticker(!showSticker)} aria-label="Stickers" className="w-8 h-8 rounded-full flex items-center justify-center text-white/45 hover:text-white hover:bg-white/[0.06] active:scale-[0.96] transition-all" title="Stickers">
              <Sticker className="w-5 h-5" />
            </button>

            {chatId && <button type="button" onClick={() => setShowSchedule(!showSchedule)} aria-label="Schedule message" className="w-8 h-8 rounded-full flex items-center justify-center text-white/45 hover:text-white hover:bg-white/[0.06] active:scale-[0.96] transition-all" title="Schedule">
              <CalendarClock className="w-5 h-5" />
            </button>}

            <button
              type="button"
              onClick={() => setShowAttach(!showAttach)}
              aria-label="Attach file"
              className="w-9 h-9 rounded-full flex items-center justify-center text-white/45 hover:text-white hover:bg-white/[0.06] active:scale-[0.96] transition-all"
            >
              <Paperclip className="w-6 h-6" />
            </button>

            <button
              type="button"
              onClick={() => setViewOnce(!viewOnce)}
              className={`w-8 h-8 rounded-full flex items-center justify-center active:scale-[0.96] transition-all ${viewOnce ? "text-emerald-400 bg-emerald-500/10" : "text-white/45 hover:text-white hover:bg-white/[0.06]"}`}
              title={viewOnce ? "View-once enabled" : "View-once disabled"}
            >
              <Eye className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={startVideoRecording}
              className="w-8 h-8 rounded-full flex items-center justify-center text-white/45 hover:text-white hover:bg-white/[0.06] active:scale-[0.96] transition-all"
              title="Record video"
            >
              <Video className="w-5 h-5" />
            </button>
          </>
        )}

        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileChange}
          className="hidden"
          accept="image/*,video/*,audio/*,.pdf,.zip,.txt"
        />

        <textarea
          ref={composerRef}
          value={text}
          onChange={handleChange}
          onKeyDown={handleComposerKeyDown}
          placeholder={disabled ? "Only admins can post" : "Type a message..."}
          disabled={disabled}
          rows={1}
          className="flex-1 min-h-11 max-h-32 resize-none overflow-y-auto px-4 py-2.5 bg-white/[0.06] text-white rounded-2xl border border-white/[0.08] shadow-inner shadow-black/10 placeholder:text-white/30 focus:outline-none focus:bg-white/[0.08] focus:border-white/20 text-sm leading-5 disabled:opacity-50"
        />

        {text.trim() ? (
          <button
            type="submit"
            aria-label="Send message"
            className="w-10 h-10 bg-white text-black rounded-full hover:bg-white/90 active:scale-[0.96] transition-all flex items-center justify-center shadow-sm"
          >
            <Send className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={startRecording}
            aria-label="Record voice note"
            className="w-10 h-10 bg-white text-black rounded-full hover:bg-white/90 active:scale-[0.96] transition-all flex items-center justify-center shadow-sm"
          >
            <Mic className="w-5 h-5" />
          </button>
        )}
      </form>
    </div>
  );
}
