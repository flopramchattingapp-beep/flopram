"use client";

import { useState } from "react";
import { AlarmClock, ArrowLeft, HelpCircle, Timer, Eye } from "lucide-react";
import { featuresApi } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";

const STANDARD_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

const REMINDER_OPTIONS = [
  { label: "1 hour", hours: 1 },
  { label: "2 hours", hours: 2 },
  { label: "4 hours", hours: 4 },
  { label: "8 hours", hours: 8 },
  { label: "Tomorrow", hours: 24 },
];

interface ReactionQueriesProps {
  messageId: string;
  onReaction: (messageId: string, emoji: string) => void;
  onClose: () => void;
}

export default function ReactionQueries({ messageId, onReaction, onClose }: ReactionQueriesProps) {
  const [subPopup, setSubPopup] = useState<"poll" | "reminder" | null>(null);
  const [loading, setLoading] = useState(false);
  const { addToast } = useToast();

  const handleEyeball = async () => {
    setLoading(true);
    try {
      await featuresApi.eyeball(messageId);
      addToast("Bookmarked", "Message saved to your eyeball digest");
      onClose();
    } catch {
      addToast("Error", "Failed to bookmark message");
    } finally {
      setLoading(false);
    }
  };

  const handleReminder = async (hours: number) => {
    setLoading(true);
    try {
      await featuresApi.createReminder(messageId, hours);
      addToast("Reminder set", `You'll be reminded in ${hours}h`);
      onClose();
    } catch {
      addToast("Error", "Failed to set reminder");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="absolute bottom-full mb-2 left-0 z-50" onClick={(e) => e.stopPropagation()}>
      <div className="bg-[#17171c]/95 border border-white/10 rounded-2xl shadow-2xl backdrop-blur-xl p-2 min-w-[264px]">
        {subPopup === "reminder" ? (
          <div className="space-y-1">
            <p className="text-[11px] text-gray-400 px-2 pt-1">Remind me in...</p>
            {REMINDER_OPTIONS.map((opt) => (
              <button
                key={opt.hours}
                onClick={() => handleReminder(opt.hours)}
                disabled={loading}
                className="w-full text-left px-3 py-2 text-sm text-white/80 hover:bg-white/[0.06] rounded-xl transition-colors flex items-center gap-2"
              >
                <AlarmClock className="w-4 h-4 text-white/50" /> {opt.label}
              </button>
            ))}
            <button
              onClick={() => setSubPopup(null)}
              className="w-full text-left px-3 py-2 text-sm text-white/45 hover:bg-white/[0.06] rounded-xl transition-colors flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" /> Back
            </button>
          </div>
        ) : subPopup === "poll" ? (
          <div className="space-y-1">
            <p className="text-[11px] text-gray-400 px-2 pt-1">Create a poll from this message</p>
            <button
              onClick={() => {
                addToast("Poll", "Open the poll creator with this message text");
                onClose();
              }}
              className="w-full text-left px-3 py-2 text-sm text-white/80 hover:bg-white/[0.06] rounded-xl transition-colors flex items-center gap-2"
            >
              <HelpCircle className="w-4 h-4 text-white/50" /> Start Question Poll
            </button>
            <button
              onClick={() => setSubPopup(null)}
              className="w-full text-left px-3 py-2 text-sm text-white/45 hover:bg-white/[0.06] rounded-xl transition-colors flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" /> Back
            </button>
          </div>
        ) : (
          <>
            <div className="flex gap-1 justify-between">
              {STANDARD_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  onClick={() => {
                    onReaction(messageId, emoji);
                    onClose();
                  }}
                  className="w-9 h-9 flex items-center justify-center text-xl hover:bg-white/[0.08] rounded-xl transition-all hover:scale-110 active:scale-95"
                >
                  {emoji}
                </button>
              ))}
            </div>
            <div className="border-t border-white/[0.08] my-1.5" />
            <div className="flex gap-1 justify-center">
              <button
                onClick={() => setSubPopup("poll")}
                aria-label="Question Poll"
                className="w-9 h-9 flex items-center justify-center text-white/70 hover:bg-white/[0.08] hover:text-white rounded-xl transition-all hover:scale-110 active:scale-95"
                title="Question Poll"
              >
                <HelpCircle className="w-5 h-5" />
              </button>
              <button
                onClick={() => setSubPopup("reminder")}
                aria-label="Set Reminder"
                className="w-9 h-9 flex items-center justify-center text-white/70 hover:bg-white/[0.08] hover:text-white rounded-xl transition-all hover:scale-110 active:scale-95"
                title="Set Reminder"
              >
                <Timer className="w-5 h-5" />
              </button>
              <button
                onClick={handleEyeball}
                disabled={loading}
                aria-label="Save to eyeball digest"
                className="w-9 h-9 flex items-center justify-center text-white/70 hover:bg-white/[0.08] hover:text-white rounded-xl transition-all hover:scale-110 active:scale-95 disabled:opacity-50"
                title="Eyeballs"
              >
                <Eye className="w-5 h-5" />
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
