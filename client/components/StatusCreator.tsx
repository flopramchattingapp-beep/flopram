"use client";

import { useState, useRef } from "react";
import { statusApi } from "@/lib/api";

interface StatusCreatorProps {
  onCreated: () => void;
  onClose: () => void;
}

const COLORS = ["#16a34a", "#2563eb", "#dc2626", "#9333ea", "#ea580c", "#0891b2", "#c026d3", "#000000"];

export default function StatusCreator({ onCreated, onClose }: StatusCreatorProps) {
  const [text, setText] = useState("");
  const [backgroundColor, setBackgroundColor] = useState("#16a34a");
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setMediaFile(file);
      const url = URL.createObjectURL(file);
      setMediaPreview(url);
    }
  };

  const handlePost = async () => {
    if (!text.trim() && !mediaFile) return;
    setLoading(true);
    try {
      const formData = new FormData();
      if (text.trim()) formData.append("text", text.trim());
      formData.append("backgroundColor", backgroundColor);
      if (mediaFile) formData.append("media", mediaFile);
      await statusApi.create(formData);
      onCreated();
    } catch {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center" onClick={onClose}>
      <div
        className="bg-gray-900 rounded-2xl w-96 max-w-[calc(100vw-2rem)] overflow-hidden border border-gray-800 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b border-gray-800">
          <button onClick={onClose} className="text-gray-400 hover:text-white text-sm">
            Cancel
          </button>
          <span className="text-white font-medium text-sm">New Status</span>
          <button
            onClick={handlePost}
            disabled={loading || (!text.trim() && !mediaFile)}
            className="text-green-500 font-medium text-sm disabled:opacity-40"
          >
            {loading ? "Posting..." : "Post"}
          </button>
        </div>

        <div
          className="aspect-[3/4] flex items-center justify-center relative"
          style={{ backgroundColor }}
        >
          {mediaPreview ? (
            <img src={mediaPreview} alt="" className="w-full h-full object-cover" />
          ) : (
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="What's on your mind?"
              className="w-full h-full bg-transparent text-white text-center text-xl font-medium p-8 resize-none focus:outline-none placeholder-white/50"
              autoFocus
            />
          )}

          <button
            onClick={() => fileRef.current?.click()}
            className="absolute bottom-4 right-4 p-2 bg-black/50 rounded-full text-white hover:bg-black/70 transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </button>
        </div>

        <input type="file" ref={fileRef} onChange={handleFileChange} className="hidden" accept="image/*,video/*" />

        <div className="flex gap-2 p-3 justify-center">
          {COLORS.map((color) => (
            <button
              key={color}
              onClick={() => { setBackgroundColor(color); setMediaFile(null); setMediaPreview(null); }}
              className={`w-7 h-7 rounded-full border-2 transition-all ${
                backgroundColor === color ? "border-white scale-110" : "border-transparent"
              }`}
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
