"use client";

import { useState, useRef, useEffect } from "react";
import { statusApi } from "@/lib/api";

interface StatusCreatorProps {
  onCreated: () => void;
  onClose: () => void;
}

const COLORS = ["#16a34a", "#2563eb", "#dc2626", "#9333ea", "#ea580c", "#0891b2", "#c026d3", "#000000"];
const VIDEO_EXTENSIONS = new Set(["mp4", "m4v", "mov", "webm", "3gp", "3gpp", "3g2", "mkv", "avi", "mpeg", "mpg"]);
const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "gif", "webp", "heic", "heif"]);

/**
 * WhatsApp-style status composer:
 *  - multi-select photos AND videos (one status is posted per file)
 *  - caption/prompt text can be written WITH media selected
 *  - videos preview with a real <video> element (playable before posting)
 *  - upload progress ("Posting 2/3…") for multi-file posts
 */
export default function StatusCreator({ onCreated, onClose }: StatusCreatorProps) {
  const [text, setText] = useState("");
  const [backgroundColor, setBackgroundColor] = useState("#16a34a");
  const [files, setFiles] = useState<File[]>([]);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewIsVideo, setPreviewIsVideo] = useState(false);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  // Revoke the object URL when it changes / on unmount.
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const acceptFiles = (list: FileList | null) => {
    if (!list) return;
    const media = Array.from(list).filter((file) => {
      const extension = file.name.split(".").pop()?.toLowerCase() || "";
      return file.type.startsWith("image/") || file.type.startsWith("video/") || VIDEO_EXTENSIONS.has(extension) || IMAGE_EXTENSIONS.has(extension);
    });
    if (!media.length) return;
    // Cap the batch: 10 statuses per post keeps uploads snappy.
    setFiles(media.slice(0, 10));
    const first = media[0];
    const firstExtension = first.name.split(".").pop()?.toLowerCase() || "";
    setPreviewIsVideo(first.type.startsWith("video/") || VIDEO_EXTENSIONS.has(firstExtension));
    setPreviewUrl(URL.createObjectURL(first));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    acceptFiles(e.target.files);
    e.target.value = "";
  };

  const handlePost = async () => {
    const caption = text.trim();
    if (!caption && files.length === 0) return;
    setLoading(true);
    setError("");
    const total = files.length;
    try {
      for (let i = 0; i < total; i++) {
        setProgress(total > 1 ? `Posting ${i + 1}/${total}…` : "Posting…");
        const formData = new FormData();
        if (caption) formData.append("text", caption);
        formData.append("backgroundColor", backgroundColor);
        formData.append("media", files[i]);
        await statusApi.create(formData);
      }
      if (total === 0) {
        // Text-only status.
        setProgress("Posting…");
        const formData = new FormData();
        formData.append("text", caption);
        formData.append("backgroundColor", backgroundColor);
        await statusApi.create(formData);
      }
      onCreated();
    } catch (e: any) {
      setError(e?.message || "Upload failed — check your connection and try again.");
      setLoading(false);
      setProgress("");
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
            disabled={loading || (!text.trim() && files.length === 0)}
            className="text-green-500 font-medium text-sm disabled:opacity-40"
          >
            {loading ? "Posting..." : "Post"}
          </button>
        </div>

        <div
          className="aspect-[3/4] flex items-center justify-center relative"
          style={{ backgroundColor }}
        >
          {previewUrl ? (
            previewIsVideo ? (
              <video src={previewUrl} autoPlay muted loop playsInline className="w-full h-full object-cover" />
            ) : (
              <img src={previewUrl} alt="" className="w-full h-full object-cover" />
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

          {files.length > 1 && (
            <span className="absolute top-3 left-3 px-2 py-1 rounded-full bg-black/60 text-white text-[11px] font-medium">
              {files.length} items — one status each
            </span>
          )}

          {/* Add / reselect media. With media selected the text field below
              acts as the caption, like WhatsApp. */}
          <button
            onClick={() => fileRef.current?.click()}
            className="absolute bottom-4 right-4 p-2 bg-black/50 rounded-full text-white hover:bg-black/70 transition-colors"
            title={files.length ? "Change photos/videos" : "Add photo or video"}
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </button>
        </div>

        {/* Caption: always available, even over media. */}
        <div className="px-4 pt-3 border-t border-gray-800">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={files.length ? "Add a caption…" : "What's on your mind?"}
            rows={2}
            className="w-full bg-transparent text-white text-sm p-2 resize-none focus:outline-none placeholder-gray-500"
          />
        </div>

        <input
          type="file"
          ref={fileRef}
          onChange={handleFileChange}
          className="hidden"
          accept="image/*,video/*"
          multiple
        />

        <div className="flex gap-2 p-3 justify-center">
          {COLORS.map((color) => (
            <button
              key={color}
              onClick={() => { setBackgroundColor(color); setFiles([]); setPreviewUrl(null); }}
              className={`w-7 h-7 rounded-full border-2 transition-all ${
                backgroundColor === color ? "border-white scale-110" : "border-transparent"
              }`}
              style={{ backgroundColor: color }}
            />
          ))}
        </div>

        {(progress || error) && (
          <div className={`px-4 py-2 text-xs text-center ${error ? "text-red-400" : "text-green-400"}`}>
            {error || progress}
          </div>
        )}
      </div>
    </div>
  );
}
