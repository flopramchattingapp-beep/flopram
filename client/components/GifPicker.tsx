"use client";

import { useState } from "react";
import { Search, X, ImagePlus } from "lucide-react";
import { launchApi } from "@/lib/api";
import SafeImage from "@/components/ui/SafeImage";

type GifResult = { id: string; title: string | null; url: string; previewUrl: string | null };

export default function GifPicker({ onSelect, onClose }: { onSelect: (url: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GifResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const search = async (value = query) => {
    const term = value.trim();
    if (!term) return;
    setLoading(true);
    setError("");
    try {
      const response = await launchApi.searchGifs(term, 24);
      setResults(Array.isArray(response?.results) ? response.results : []);
      if (response?.configured === false) setError("Add GIPHY_API_KEY to the Render server to enable GIF search.");
    } catch (err) {
      setResults([]);
      setError(err instanceof Error ? err.message : "GIF search is not available. Check the Giphy provider key.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full">
      <form onSubmit={(event) => { event.preventDefault(); void search(); }} className="flex items-center gap-2 mb-3">
        <div className="flex-1 flex items-center gap-2 rounded-xl bg-white/[0.06] border border-white/10 px-3 py-2">
          <Search className="w-4 h-4 text-white/40" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search GIFs…" className="min-w-0 flex-1 bg-transparent outline-none text-sm text-white placeholder:text-white/35" />
        </div>
        <button type="submit" disabled={loading || !query.trim()} className="rounded-xl bg-blue-600 text-white px-3 py-2 text-xs font-semibold disabled:opacity-50">{loading ? "…" : "Search"}</button>
      </form>
      <div className="flex items-center justify-between mb-2">
        <button type="button" onClick={() => document.getElementById("flopram-own-gif")?.click()} className="inline-flex items-center gap-1.5 text-xs text-white/70 hover:text-white">
          <ImagePlus className="w-4 h-4" /> Use a GIF from your device
        </button>
        <button type="button" onClick={onClose} aria-label="Close GIF picker" className="text-white/40 hover:text-white"><X className="w-4 h-4" /></button>
        <input id="flopram-own-gif" type="file" accept="image/gif" className="hidden" onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onSelect(URL.createObjectURL(file));
          event.currentTarget.value = "";
        }} />
      </div>
      {error && <p className="text-xs text-amber-300/90 py-3">{error}</p>}
      {loading ? <p className="text-xs text-white/50 py-8 text-center">Searching GIFs…</p> :
        results.length ? <div className="grid grid-cols-3 gap-2 max-h-56 overflow-y-auto">
          {results.map((gif) => <button key={gif.id} type="button" onClick={() => onSelect(gif.url)} className="aspect-square overflow-hidden rounded-lg bg-white/5">
            <SafeImage src={gif.previewUrl || gif.url} alt={gif.title || "GIF"} className="w-full h-full" imgClassName="w-full h-full object-cover" fallback={<span className="block w-full h-full bg-white/5" />} />
          </button>)}
        </div> : !error && <p className="text-xs text-white/40 py-8 text-center">Search for a GIF or choose one from your device.</p>}
    </div>
  );
}
