"use client";

import { useEffect, useRef, useState } from "react";
import { statusApi } from "@/lib/api";

interface StatusCreatorProps {
  onCreated: () => void;
  onClose: () => void;
}

interface StatusMediaItem {
  id: string;
  file: File;
  previewUrl: string;
}

const COLORS = ["#16a34a", "#2563eb", "#dc2626", "#9333ea", "#ea580c", "#0891b2", "#c026d3", "#000000"];
const MAX_STATUS_MEDIA = 10;
const MAX_FILE_BYTES = 50 * 1024 * 1024;

export default function StatusCreator({ onCreated, onClose }: StatusCreatorProps) {
  const [text, setText] = useState("");
  const [backgroundColor, setBackgroundColor] = useState("#16a34a");
  const [mediaItems, setMediaItems] = useState<StatusMediaItem[]>([]);
  const [activePreview, setActivePreview] = useState(0);
  const [loading, setLoading] = useState(false);
  const [completed, setCompleted] = useState(0);
  const [totalPosting, setTotalPosting] = useState(0);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const mediaItemsRef = useRef<StatusMediaItem[]>([]);
  mediaItemsRef.current = mediaItems;

  useEffect(() => () => {
    mediaItemsRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    e.target.value = "";
    if (!selected.length) return;
    if (completed > 0) {
      setError("Finish posting the remaining uploads before adding more media.");
      return;
    }
    const accepted = selected.filter((file) => file.type.startsWith("image/") || file.type.startsWith("video/"));
    if (accepted.length !== selected.length) {
      setError("Only images and videos can be posted as a status.");
    } else {
      setError("");
    }
    const tooLarge = accepted.find((file) => file.size > MAX_FILE_BYTES);
    if (tooLarge) {
      setError((tooLarge.name || "A selected file") + " is larger than the 50 MB upload limit.");
    }
    const valid = accepted.filter((file) => file.size <= MAX_FILE_BYTES);
    setMediaItems((prev) => {
      const room = Math.max(0, MAX_STATUS_MEDIA - prev.length);
      const additions = valid.slice(0, room).map((file, index) => ({
        id: Date.now() + "-" + index + "-" + file.name,
        file,
        previewUrl: URL.createObjectURL(file),
      }));
      if (valid.length > room) setError("You can post up to " + MAX_STATUS_MEDIA + " media items in one session.");
      return [...prev, ...additions];
    });
    setActivePreview(0);
  };

  const removeMedia = (id: string) => {
    const item = mediaItems.find((entry) => entry.id === id);
    if (item) URL.revokeObjectURL(item.previewUrl);
    setMediaItems((prev) => prev.filter((entry) => entry.id !== id));
    setActivePreview(0);
    setError("");
  };

  const handlePost = async () => {
    if (!text.trim() && mediaItems.length === 0) return;
    setLoading(true);
    setError("");
    let posted = completed;
    const total = totalPosting || (completed + mediaItems.length);
    setTotalPosting(total);
    try {
      if (mediaItems.length === 0) {
        const formData = new FormData();
        if (text.trim()) formData.append("text", text.trim());
        formData.append("backgroundColor", backgroundColor);
        await statusApi.create(formData);
      } else {
        const pending = [...mediaItems];
        for (const item of pending) {
          const formData = new FormData();
          if (text.trim()) formData.append("text", text.trim());
          formData.append("backgroundColor", backgroundColor);
          formData.append("media", item.file);
          await statusApi.create(formData);
          posted += 1;
          setCompleted(posted);
          setMediaItems((prev) => prev.filter((entry) => entry.id !== item.id));
        }
      }
      onCreated();
    } catch (err: any) {
      setError(
        posted > 0
          ? "Posted " + posted + " of " + total + ". The remaining items are still selected; tap Post to retry them."
          : err?.message || "Could not post status. Check your connection and try again."
      );
      setLoading(false);
    }
  };

  const activeItem = mediaItems[Math.min(activePreview, Math.max(0, mediaItems.length - 1))];

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center" onClick={onClose}>
      <div
        className="bg-gray-900 rounded-2xl w-96 max-w-[calc(100vw-2rem)] max-h-[92vh] overflow-y-auto border border-gray-800 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b border-gray-800">
          <button onClick={onClose} disabled={loading} className="text-gray-400 hover:text-white text-sm disabled:opacity-40">
            Cancel
          </button>
          <span className="text-white font-medium text-sm">New Status</span>
          <button
            onClick={handlePost}
            disabled={loading || (!text.trim() && mediaItems.length === 0)}
            className="text-green-500 font-medium text-sm disabled:opacity-40"
          >
            {loading ? (mediaItems.length ? "Uploading " + completed + "/" + (totalPosting || mediaItems.length + completed) : "Posting...") : completed > 0 ? "Retry remaining" : "Post"}
          </button>
        </div>

        <div className="aspect-[3/4] flex items-center justify-center relative bg-black" style={{ backgroundColor: activeItem ? "#000" : backgroundColor }}>
          {activeItem ? (
            activeItem.file.type.startsWith("video/") ? (
              <video key={activeItem.id} src={activeItem.previewUrl} muted autoPlay loop playsInline className="w-full h-full object-contain" />
            ) : activeItem.file.type.startsWith("image/") ? (
              <img src={activeItem.previewUrl} alt="" className="w-full h-full object-contain" />
            ) : (
              <p className="text-white text-sm">Preview unavailable</p>
            )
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
            disabled={loading || completed > 0}
            aria-label="Add photos or videos"
            className="absolute bottom-4 right-4 p-2 bg-black/60 rounded-full text-white hover:bg-black/80 transition-colors disabled:opacity-40"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </button>
          {activeItem && (
            <button
              onClick={() => removeMedia(activeItem.id)}
              disabled={loading}
              aria-label="Remove selected media"
              className="absolute bottom-4 left-4 px-3 py-2 bg-black/60 rounded-full text-white text-xs disabled:opacity-40"
            >
              Remove
            </button>
          )}
          {mediaItems.length > 0 && (
            <span className="absolute top-3 right-3 px-2 py-1 rounded-full bg-black/60 text-white text-xs">
              {activePreview + 1}/{mediaItems.length}
            </span>
          )}
        </div>

        {mediaItems.length > 0 && (
          <div className="flex gap-2 overflow-x-auto p-3 border-b border-gray-800">
            {mediaItems.map((item, index) => (
              <button
                key={item.id}
                onClick={() => setActivePreview(index)}
                className={"relative flex-shrink-0 w-14 h-14 rounded-lg overflow-hidden border-2 " + (index === activePreview ? "border-green-500" : "border-transparent")}
                aria-label={"Preview media " + (index + 1)}
              >
                {item.file.type.startsWith("video/") ? (
                  <video src={item.previewUrl} muted playsInline className="w-full h-full object-cover" />
                ) : (
                  <img src={item.previewUrl} alt="" className="w-full h-full object-cover" />
                )}
              </button>
            ))}
            <button
              onClick={() => fileRef.current?.click()}
              disabled={loading || completed > 0 || mediaItems.length >= MAX_STATUS_MEDIA}
              className="flex-shrink-0 w-14 h-14 rounded-lg border border-dashed border-gray-600 text-gray-300 text-xl disabled:opacity-40"
              aria-label="Add another photo or video"
            >
              +
            </button>
          </div>
        )}

        {mediaItems.length > 0 && (
          <div className="p-3">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Add a caption..."
              rows={2}
              className="w-full bg-gray-800 text-white text-sm rounded-xl p-3 resize-none focus:outline-none focus:ring-1 focus:ring-green-500 placeholder-gray-500"
            />
          </div>
        )}

        <input type="file" ref={fileRef} onChange={handleFileChange} className="hidden" accept="image/*,video/*" multiple />

        {error && <p role="alert" className="px-4 pb-3 text-xs text-amber-300">{error}</p>}
        {loading && <p className="px-4 pb-3 text-xs text-gray-400">Keep Flopram open until the uploads finish.</p>}

        {mediaItems.length === 0 && completed === 0 && (
          <div className="flex gap-2 p-3 justify-center">
            {COLORS.map((color) => (
              <button
                key={color}
                onClick={() => setBackgroundColor(color)}
                className={"w-7 h-7 rounded-full border-2 transition-all " + (backgroundColor === color ? "border-white scale-110" : "border-transparent")}
                style={{ backgroundColor: color }}
                aria-label={"Choose background " + color}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
