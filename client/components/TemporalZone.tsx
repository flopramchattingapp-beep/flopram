"use client";

import { useState } from "react";
import { featuresApi } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";

const ZONES: { label: string; value: string }[] = [
  { label: "1 Hour", value: "1h" },
  { label: "24 Hours", value: "24h" },
  { label: "3 Days", value: "3d" },
  { label: "7 Days", value: "7d" },
  { label: "30 Days", value: "30d" },
  { label: "Permanent", value: "permanent" },
];

interface TemporalZoneProps {
  chatId: string;
  currentZone: string;
  onUpdate: (zone: string) => void;
}

export default function TemporalZone({ chatId, currentZone, onUpdate }: TemporalZoneProps) {
  const [active, setActive] = useState(currentZone);
  const [loading, setLoading] = useState(false);
  const { addToast } = useToast();

  const handleSelect = async (value: string) => {
    if (value === active || loading) return;
    setLoading(true);
    try {
      await featuresApi.setTemporalZone(chatId, value);
      setActive(value);
      onUpdate(value);
    } catch {
      addToast("Error", "Failed to update temporal zone");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-2">
      <p className="text-[11px] text-gray-400 mb-2">Messages auto-archive after this period</p>
      <div className="flex flex-wrap gap-2">
        {ZONES.map((z) => (
          <button
            key={z.value}
            onClick={() => handleSelect(z.value)}
            disabled={loading}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
              active === z.value
                ? "bg-green-600 text-white shadow-lg shadow-green-600/20"
                : "bg-gray-800 text-gray-300 hover:bg-gray-700 border border-gray-700"
            } ${loading ? "opacity-50 cursor-not-allowed" : ""}`}
          >
            {z.label}
          </button>
        ))}
      </div>
    </div>
  );
}
