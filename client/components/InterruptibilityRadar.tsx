"use client";

import { useState, useEffect } from "react";
import { BookOpen, Car, Moon, Zap } from "lucide-react";
import { featuresApi } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";

const PRESENCE_MODES = [
  { value: "available", label: "Available", Icon: null, color: "text-emerald-400", dotColor: "bg-emerald-400" },
  { value: "deep_focus", label: "Deep Focus", Icon: BookOpen, color: "text-blue-400", dotColor: "bg-blue-400" },
  { value: "in_transit", label: "In Transit", Icon: Car, color: "text-orange-400", dotColor: "bg-orange-400" },
  { value: "recharge", label: "Recharge Mode", Icon: Moon, color: "text-purple-400", dotColor: "bg-purple-400" },
  { value: "urgent_only", label: "Urgent Only", Icon: Zap, color: "text-red-400", dotColor: "bg-red-400" },
];

interface InterruptibilityRadarProps {
  userId: string;
  isOwn?: boolean;
  username: string;
}

export default function InterruptibilityRadar({ userId, isOwn, username }: InterruptibilityRadarProps) {
  const [mode, setMode] = useState<string>("available");
  const [showDropdown, setShowDropdown] = useState(false);
  const [loading, setLoading] = useState(false);
  const { addToast } = useToast();

  useEffect(() => {
    if (!isOwn) {
      featuresApi
        .getPresence(userId)
        .then((data) => setMode(data.mode || "available"))
        .catch(() => {});
    }
  }, [userId, isOwn]);

  const current = PRESENCE_MODES.find((m) => m.value === mode) || PRESENCE_MODES[0];

  const handleSet = async (newMode: string) => {
    setLoading(true);
    try {
      await featuresApi.setPresence(newMode);
      setMode(newMode);
      setShowDropdown(false);
    } catch {
      addToast("Error", "Failed to update presence");
    } finally {
      setLoading(false);
    }
  };

  if (!isOwn) {
    return (
      <span className="inline-flex items-center gap-1" title={`${username} is ${current.label}`}>
        <span className={`w-2 h-2 rounded-full ${current.dotColor}`} />
        <span className="text-[10px] text-gray-400">{current.label}</span>
      </span>
    );
  }

  return (
    <div className="relative">
      <button
        onClick={() => setShowDropdown(!showDropdown)}
        className="flex items-center gap-2 px-3 py-1.5 bg-gray-800 border border-gray-700 rounded-lg text-sm text-gray-200 hover:bg-gray-700 transition-colors"
      >
        <span className={`w-2 h-2 rounded-full ${current.dotColor}`} />
        {current.Icon && <current.Icon className="w-3.5 h-3.5 text-gray-300" />}
        <span>{current.label}</span>
        <svg className={`w-3 h-3 text-gray-400 transition-transform ${showDropdown ? "rotate-180" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {showDropdown && (
        <div className="absolute top-full mt-1 right-0 bg-gray-800 border border-gray-700 rounded-xl shadow-2xl py-1 min-w-[180px] z-50">
          {PRESENCE_MODES.map((m) => (
            <button
              key={m.value}
              onClick={() => handleSet(m.value)}
              disabled={loading}
              className={`w-full flex items-center gap-3 px-4 py-2.5 text-sm transition-colors ${
                mode === m.value
                  ? "bg-gray-700 text-white"
                  : "text-gray-300 hover:bg-gray-750 hover:bg-gray-700/50"
              }`}
            >
              <span className={`w-2.5 h-2.5 rounded-full ${m.dotColor}`} />
              {m.Icon ? <m.Icon className="w-4 h-4 text-gray-300" /> : <span className="w-4" />}
              <span>{m.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
