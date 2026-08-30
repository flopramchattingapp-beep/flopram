"use client";

import { useState } from "react";

interface AIPanelProps {
  onChatStart: (initialMessage?: string) => void;
}

const SUGGESTIONS = [
  { icon: "💡", label: "Explain code", prompt: "Explain how async/await works in JavaScript" },
  { icon: "✍️", label: "Write an email", prompt: "Write a professional email requesting a meeting" },
  { icon: "🐛", label: "Debug code", prompt: "Help me debug this error: TypeError: Cannot read properties of undefined" },
  { icon: "🖼️", label: "Generate an image", prompt: "Generate an image of a sunset over a futuristic city" },
  { icon: "🎨", label: "Brainstorm ideas", prompt: "Give me 5 creative project ideas for a portfolio" },
  { icon: "📸", label: "Analyze an image", prompt: "Upload an image and ask AI to describe or analyze it" },
];

export default function AIPanel({ onChatStart }: AIPanelProps) {
  const [input, setInput] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    onChatStart(input.trim());
    setInput("");
  };

  return (
    <div className="w-full h-full bg-gray-950 border-r border-gray-800 flex flex-col">
      <div className="p-3 border-b border-gray-800">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-green-400 to-emerald-600 flex items-center justify-center">
            <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.75 3.104v5.714a2.25 2.25 0 01-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 014.5 0m0 0v5.714a2.25 2.25 0 00.659 1.591L19 14.5m-4.25-11.396c.251.023.501.05.75.082M12 21a8.966 8.966 0 005.982-2.275M12 21a8.966 8.966 0 01-5.982-2.275M15.75 3.186a24.28 24.28 0 012.164.137m-15.56 0c.25-.032.5-.063.75-.095M12 3v2.25" />
            </svg>
          </div>
          <div>
            <h2 className="text-sm font-bold text-white">Flopram AI</h2>
            <p className="text-[10px] text-green-400">Powered by Gemini</p>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        <div className="mb-4">
          <p className="text-gray-400 text-xs mb-3">Try asking about:</p>
          <div className="space-y-2">
            {SUGGESTIONS.map((s) => (
              <button
                key={s.label}
                onClick={() => onChatStart(s.prompt)}
                className="w-full p-3 bg-gray-800/50 hover:bg-gray-800 rounded-xl text-left transition-colors border border-gray-800 hover:border-gray-700"
              >
                <div className="flex items-center gap-2">
                  <span className="text-base">{s.icon}</span>
                  <span className="text-white text-sm">{s.label}</span>
                </div>
                <p className="text-gray-500 text-xs mt-1 line-clamp-1">{s.prompt}</p>
              </button>
            ))}
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="p-3 border-t border-gray-800">
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask anything..."
            className="flex-1 px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 text-sm"
          />
          <button
            type="submit"
            disabled={!input.trim()}
            className="p-2 bg-green-600 text-white rounded-lg hover:bg-green-500 transition-colors disabled:opacity-40"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
            </svg>
          </button>
        </div>
      </form>
    </div>
  );
}
