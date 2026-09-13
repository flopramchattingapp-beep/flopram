"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { ArrowLeft, Sparkles, Send, ImagePlus, X } from "lucide-react";
import { aiApi } from "@/lib/api";
import { AiMark } from "./AIPanel";

interface AIImage {
  mimeType: string;
  data: string;
}

interface AIMessage {
  role: "user" | "assistant";
  content: string;
  images?: AIImage[];
  generatedImages?: AIImage[];
}

interface AIChatWindowProps {
  initialMessage?: string;
  contextLabel?: string;
  onBack: () => void;
}

export default function AIChatWindow({ initialMessage, contextLabel, onBack }: AIChatWindowProps) {
  const [messages, setMessages] = useState<AIMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [attachedImages, setAttachedImages] = useState<AIImage[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialMessage && messages.length === 0) {
      sendMessage(initialMessage, []);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const handleImageAttach = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    Array.from(files).forEach((file) => {
      if (!file.type.startsWith("image/")) return;
      if (attachedImages.length + files.length > 5) return;

      const reader = new FileReader();
      reader.onload = () => {
        const base64 = (reader.result as string).split(",")[1];
        const img: AIImage = { mimeType: file.type, data: base64 };
        setAttachedImages((prev) => [...prev, img]);
        setPreviews((prev) => [...prev, URL.createObjectURL(file)]);
      };
      reader.readAsDataURL(file);
    });

    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [attachedImages.length]);

  const removeAttached = useCallback((index: number) => {
    setAttachedImages((prev) => prev.filter((_, i) => i !== index));
    setPreviews((prev) => {
      URL.revokeObjectURL(prev[index]);
      return prev.filter((_, i) => i !== index);
    });
  }, []);

  const sendMessage = async (text: string, images: AIImage[]) => {
    const userMsg: AIMessage = { role: "user", content: text, images: images.length > 0 ? images : undefined };
    const allMessages = [...messages, userMsg];
    setMessages(allMessages);
    setInput("");
    setAttachedImages([]);
    setPreviews([]);
    setLoading(true);

    try {
      const data = await aiApi.chat(allMessages);
      setMessages([...allMessages, {
        role: "assistant",
        content: data.text || "",
        generatedImages: data.images && data.images.length > 0 ? data.images : undefined,
      }]);
    } catch (err: any) {
      setMessages([...allMessages, { role: "assistant", content: `Error: ${err.message}` }]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if ((!input.trim() && attachedImages.length === 0) || loading) return;
    sendMessage(input.trim() || "Describe this image", attachedImages);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 bg-[#04060d] relative overflow-hidden">
      <div className="absolute inset-0 pointer-events-none">
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(90% 40% at 50% -5%, rgba(47,123,255,0.12), transparent 60%), linear-gradient(180deg, #070b16 0%, #04060d 60%, #020409 100%)",
          }}
        />
      </div>

      {/* header */}
      <div className="relative flex items-center gap-3 px-4 py-3 border-b border-white/[0.06] bg-[#04060d]/80 backdrop-blur-xl flex-shrink-0">
        <button
          onClick={onBack}
          aria-label="Back"
          className="w-9 h-9 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 active:scale-95 transition-all"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <AiMark size="sm" />
        <div className="min-w-0 flex-1">
          <h2 className="text-white font-semibold text-[15px] leading-tight">Flopram AI</h2>
          <p className="text-white/40 text-[11px] truncate">Your conversations, understood.</p>
        </div>
        {contextLabel && (
          <span className="px-2.5 py-1 rounded-full bg-[#2f7bff]/15 border border-cyan-300/25 text-cyan-100 text-[11px] font-medium truncate max-w-[160px] flex-shrink-0">
            {contextLabel}
          </span>
        )}
      </div>

      <div className="relative flex-1 min-h-0 overflow-y-auto px-4 py-4">
        {messages.length === 0 && !loading && (
          <div className="flex items-center justify-center h-full">
            <div className="text-center max-w-xs animate-rise">
              <div className="flex justify-center mb-4">
                <AiMark size="lg" />
              </div>
              <h2 className="text-lg font-bold text-white tracking-tight">Flopram AI</h2>
              <p className="text-white/40 text-[13px] mt-1 leading-relaxed">
                Summaries, drafts, translations and answers — grounded in your chats.
              </p>
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <div key={i} className={`flex mb-3 animate-arrival-fade ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
            {msg.role === "user" ? (
              <div className="max-w-[80%] rounded-[18px] rounded-br-md px-4 py-2.5 bg-gradient-to-br from-[#3b86ff] via-[#2f6bf0] to-[#1e4fc4] border border-white/[0.14] text-white shadow-[0_10px_28px_-14px_rgba(47,123,255,0.55)]">
                {msg.images && msg.images.length > 0 && (
                  <div className="flex flex-wrap gap-2 mb-2">
                    {msg.images.map((img, j) => (
                      <img
                        key={j}
                        src={`data:${img.mimeType};base64,${img.data}`}
                        alt="Attached"
                        className="max-w-[200px] max-h-[200px] rounded-xl object-cover"
                      />
                    ))}
                  </div>
                )}
                {msg.content && (
                  <p className="text-[14.5px] whitespace-pre-wrap leading-[1.55]">{msg.content}</p>
                )}
              </div>
            ) : (
              <div className="max-w-[85%] rounded-[18px] rounded-bl-md px-4 py-3 bg-[#0d1324]/85 border border-cyan-300/[0.16] backdrop-blur-xl shadow-[0_10px_28px_-14px_rgba(0,0,0,0.8)]">
                <div className="flex items-center gap-1.5 mb-1.5">
                  <Sparkles className="w-3 h-3 text-cyan-300" />
                  <span className="text-[10px] font-bold tracking-[0.16em] text-cyan-200">FLOPRAM AI</span>
                </div>
                {msg.content && (
                  <p className="text-[14px] whitespace-pre-wrap leading-[1.6] text-white/90">{msg.content}</p>
                )}
                {msg.generatedImages && msg.generatedImages.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {msg.generatedImages.map((img, j) => (
                      <img
                        key={j}
                        src={`data:${img.mimeType};base64,${img.data}`}
                        alt="AI Generated"
                        className="max-w-[300px] max-h-[300px] rounded-xl object-cover border border-white/10"
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex justify-start mb-3">
            <div className="rounded-[18px] rounded-bl-md px-4 py-3.5 bg-[#0d1324]/85 border border-cyan-300/[0.16]">
              <div className="flex gap-1.5">
                <div className="w-1.5 h-1.5 bg-cyan-300 rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                <div className="w-1.5 h-1.5 bg-cyan-300 rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                <div className="w-1.5 h-1.5 bg-cyan-300 rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* composer */}
      <div className="relative px-3 pb-3 pt-1 flex-shrink-0">
        {previews.length > 0 && (
          <div className="flex gap-2 px-1 pb-2">
            {previews.map((src, i) => (
              <div key={i} className="relative group">
                <img src={src} alt="Preview" className="w-14 h-14 rounded-xl object-cover border border-white/10" />
                <button
                  onClick={() => removeAttached(i)}
                  aria-label="Remove image"
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-white text-black rounded-full text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="rounded-[28px] border border-white/10 bg-[#0d1324]/80 backdrop-blur-2xl p-1.5 pl-2 flex items-center gap-1 shadow-[0_16px_40px_-16px_rgba(0,0,0,0.7)]">
          <input
            type="file"
            ref={fileInputRef}
            accept="image/*"
            multiple
            onChange={handleImageAttach}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={loading}
            aria-label="Attach image"
            className="w-10 h-10 rounded-full flex items-center justify-center text-white/55 hover:text-white hover:bg-white/[0.07] active:scale-95 transition-all disabled:opacity-40 flex-shrink-0"
          >
            <ImagePlus className="w-5 h-5" />
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={attachedImages.length > 0 ? "Ask about the image…" : "Ask Flopram AI…"}
            disabled={loading}
            className="flex-1 min-w-0 bg-transparent text-white placeholder:text-white/30 focus:outline-none text-[15px] disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={(!input.trim() && attachedImages.length === 0) || loading}
            aria-label="Send"
            className="w-10 h-10 bg-gradient-to-br from-[#3b86ff] to-[#0ea5e9] text-white rounded-full hover:brightness-110 active:scale-95 transition-all flex items-center justify-center disabled:opacity-40 flex-shrink-0"
          >
            <Send className="w-[18px] h-[18px]" />
          </button>
        </form>
      </div>
    </div>
  );
}
