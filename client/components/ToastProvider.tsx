"use client";

import { useState, useEffect, useCallback, createContext, useContext, useRef } from "react";

interface Toast {
  id: string;
  title: string;
  body: string;
  chatId?: string;
  icon?: string;
}

interface ToastContextType {
  toasts: Toast[];
  addToast: (title: string, body: string, chatId?: string, icon?: string) => void;
  removeToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextType>({ toasts: [], addToast: () => {}, removeToast: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef<Map<string, NodeJS.Timeout>>(new Map());

  const removeToast = useCallback((id: string) => {
    const timer = timers.current.get(id);
    if (timer) { clearTimeout(timer); timers.current.delete(id); }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback((title: string, body: string, chatId?: string, icon?: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-4), { id, title, body, chatId, icon }]);
    const timer = setTimeout(() => removeToast(id), 5000);
    timers.current.set(id, timer);
  }, [removeToast]);

  useEffect(() => {
    return () => { timers.current.forEach((t) => clearTimeout(t)); };
  }, []);

  return (
    <ToastContext.Provider value={{ toasts, addToast, removeToast }}>
      {children}
      <div className="fixed top-4 right-4 z-[9999] flex flex-col gap-2 pointer-events-none max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            onClick={() => {
              if (t.chatId) {
                window.dispatchEvent(new CustomEvent("open-chat", { detail: { chatId: t.chatId } }));
              }
              removeToast(t.id);
            }}
            className="pointer-events-auto bg-[#0a0f1c]/92 backdrop-blur-2xl border border-white/10 rounded-2xl px-4 py-3 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.8)] cursor-pointer hover:border-cyan-300/25 transition-all animate-slideIn max-w-xs"
          >
            <div className="flex items-center gap-3">
              {t.icon ? (
                <img src={t.icon} alt="" className="w-8 h-8 rounded-full object-cover flex-shrink-0" />
              ) : (
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#2f7bff] to-[#0ea5e9] flex items-center justify-center text-xs font-bold text-white flex-shrink-0">
                  {t.title.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-white text-sm font-medium truncate">{t.title}</p>
                <p className="text-gray-400 text-xs truncate">{t.body}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
