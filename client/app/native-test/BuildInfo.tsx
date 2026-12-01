"use client";

import { useEffect, useState } from "react";

type BuildInfo = Record<string, string>;

function parseBuildInfo(text: string): BuildInfo {
  const info: BuildInfo = {};
  for (const line of text.split(/\r?\n/)) {
    const separator = line.indexOf("=");
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    if (key) info[key] = value;
  }
  return info;
}

function formatBuiltAt(value?: string) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function NativeBuildInfo() {
  const [info, setInfo] = useState<BuildInfo | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // A unique query avoids a stale CDN copy of the metadata right after
        // CI replaces the APK; the files themselves stay statically hosted.
        const stamp = Date.now();
        const [infoResponse, notesResponse] = await Promise.all([
          fetch(`/downloads/native/build-info.txt?t=${stamp}`, { cache: "no-store" }),
          fetch(`/downloads/native/notes.txt?t=${stamp}`, { cache: "no-store" }),
        ]);
        if (!infoResponse.ok) throw new Error("build metadata unavailable");
        const infoText = await infoResponse.text();
        const notesText = notesResponse.ok ? await notesResponse.text() : "";
        if (cancelled) return;
        setInfo(parseBuildInfo(infoText));
        setNotes(
          notesText
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean)
        );
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (failed) {
    return (
      <p className="mt-4 text-xs leading-5 text-white/40">
        Build metadata is temporarily unavailable. The download above still points at the latest
        verified build.
      </p>
    );
  }

  if (!info) {
    return <p className="mt-4 text-xs text-white/35">Reading build metadata…</p>;
  }

  const rows: Array<[string, string | null]> = [
    ["Version", info.version ? `${info.version} (${info.versionCode ?? "?"})` : null],
    ["Built", formatBuiltAt(info.builtAt)],
    ["Package", info.package || null],
    ["Source commit", (info.sourceCommit || info.commit) ? (info.sourceCommit || info.commit).slice(0, 12) : null],
  ];

  return (
    <div className="mt-5 border-t border-white/10 pt-4">
      <dl className="grid gap-2 text-xs sm:grid-cols-2">
        {rows
          .filter(([, value]) => Boolean(value))
          .map(([label, value]) => (
            <div key={label} className="rounded-lg bg-white/[0.03] px-3 py-2">
              <dt className="text-white/35">{label}</dt>
              <dd className="mt-0.5 font-mono text-white/75">{value}</dd>
            </div>
          ))}
      </dl>

      {info.sha256 && (
        <div className="mt-3 rounded-lg bg-white/[0.03] px-3 py-2">
          <p className="text-xs text-white/35">SHA-256</p>
          <p className="mt-0.5 break-all font-mono text-[11px] leading-5 text-white/70">
            {info.sha256}
          </p>
        </div>
      )}

      {notes.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-medium text-white/70">What is in this build</p>
          <ul className="mt-2 space-y-1.5 text-xs leading-5 text-white/50">
            {notes.map((note) => (
              <li key={note} className="flex gap-2">
                <span aria-hidden="true" className="text-emerald-400/70">
                  •
                </span>
                <span>{note}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
