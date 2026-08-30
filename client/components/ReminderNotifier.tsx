"use client";

import { useEffect, useRef } from "react";
import { featuresApi } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";

export default function ReminderNotifier() {
  const { addToast } = useToast();
  const shownRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const check = async () => {
      try {
        const reminders: any[] = await featuresApi.getReminders();
        const now = Date.now();
        for (const r of reminders) {
          if (shownRef.current.has(r.id)) continue;
          if (new Date(r.remindAt).getTime() <= now) {
            shownRef.current.add(r.id);
            const text = r.message?.text || "A message you asked to be reminded about";
            addToast(
              "Reminder",
              text.length > 80 ? `${text.slice(0, 80)}…` : text,
              r.chatId || r.message?.chatId,
              undefined
            );
            featuresApi.dismissReminder(r.id).catch(() => {});
          }
        }
      } catch {}
    };

    check();
    const interval = setInterval(check, 15000);
    return () => clearInterval(interval);
  }, [addToast]);

  return null;
}