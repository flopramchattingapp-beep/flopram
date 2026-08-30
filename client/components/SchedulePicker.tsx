"use client";

import { useState } from "react";
import { launchApi } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";

interface SchedulePickerProps {
  chatId: string;
  onClose: () => void;
  onScheduled: () => void;
}

export default function SchedulePicker({ chatId, onClose, onScheduled }: SchedulePickerProps) {
  const [text, setText] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [saving, setSaving] = useState(false);
  const { addToast } = useToast();

  const handleSchedule = async () => {
    if (!text.trim() || !date || !time) return;
    setSaving(true);
    try {
      const dt = new Date(`${date}T${time}:00`);
      if (dt <= new Date()) { addToast("Error", "Pick a future time"); setSaving(false); return; }
      await launchApi.scheduleMessage(chatId, text, dt.toISOString());
      addToast("Scheduled", "Message will be sent at the chosen time");
      onScheduled();
      onClose();
    } catch { addToast("Error", "Failed to schedule"); }
    finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div onClick={e => e.stopPropagation()} className="bg-gray-900 rounded-2xl border border-gray-800 shadow-2xl w-full max-w-sm p-5">
        <h3 className="text-white font-bold text-lg mb-4">Schedule Message</h3>
        <textarea value={text} onChange={e => setText(e.target.value)} placeholder="Message text..." rows={3} className="w-full px-4 py-2.5 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 text-sm mb-3 resize-none" />
        <div className="flex gap-2 mb-4">
          <input type="date" value={date} onChange={e => setDate(e.target.value)} className="flex-1 px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 text-sm" />
          <input type="time" value={time} onChange={e => setTime(e.target.value)} className="flex-1 px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 text-sm" />
        </div>
        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 px-4 py-2.5 bg-gray-800 text-gray-300 rounded-lg border border-gray-700 hover:bg-gray-700 text-sm">Cancel</button>
          <button onClick={handleSchedule} disabled={!text.trim() || !date || !time || saving} className="flex-1 px-4 py-2.5 bg-green-600 text-white rounded-lg hover:bg-green-500 disabled:opacity-50 text-sm">{saving ? "Scheduling..." : "Schedule"}</button>
        </div>
      </div>
    </div>
  );
}
