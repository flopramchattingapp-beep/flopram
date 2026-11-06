"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Flop — the Flopram mark as a live character (landing page only).
 *
 * Built from the same vocabulary as /logo.png: a blue round body and a white
 * F. The eyes sit in the gap the letterform leaves on the right, so the mark
 * stays recognisable instead of turning into a separate mascot.
 *
 * Everything is SVG + a handful of timers: no animation library, no canvas,
 * no extra image downloads. Motion is fully disabled under
 * prefers-reduced-motion, and the bubble line is exposed to assistive tech
 * through aria-describedby rather than a chatty live region.
 */

const LINES = [
  "No phone number needed.",
  "Try Ghost Mode.",
  "Free to start.",
  "Your browser is already enough.",
];

const IDLE_MS = 12000;
const LINE_MS = 7000;
const BLINK_MS = 130;
const BUBBLE_ID = "flop-speech";

function clamp(value: number, max: number) {
  return Math.max(-max, Math.min(max, value));
}

export default function FlopMascot({ className = "" }: { className?: string }) {
  const [gaze, setGaze] = useState({ x: 0, y: 0 });
  const [blinking, setBlinking] = useState(false);
  const [dozing, setDozing] = useState(false);
  const [squash, setSquash] = useState(false);
  const [line, setLine] = useState(0);
  const [reduced, setReduced] = useState(false);

  const lastActivity = useRef(Date.now());
  const frame = useRef(0);
  const pending = useRef({ x: 0, y: 0 });
  const squashTimer = useRef<number | null>(null);
  const blinkTimer = useRef<number | null>(null);

  // Respect the OS setting live, not just at mount.
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  // Pupils follow the pointer / touch, throttled to one update per frame.
  useEffect(() => {
    if (reduced) return;

    const onMove = (event: PointerEvent) => {
      lastActivity.current = Date.now();
      const el = document.getElementById("flop-mascot");
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const halfW = rect.width / 2 || 1;
      const halfH = rect.height / 2 || 1;
      pending.current = {
        x: clamp((event.clientX - (rect.left + halfW)) / halfW, 1) * 5,
        y: clamp((event.clientY - (rect.top + halfH)) / halfH, 1) * 4,
      };
      if (frame.current) return;
      frame.current = window.requestAnimationFrame(() => {
        frame.current = 0;
        setGaze(pending.current);
      });
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (frame.current) window.cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [reduced]);

  // Doze off after a long stretch without input.
  useEffect(() => {
    if (reduced) {
      setDozing(false);
      return;
    }
    const id = window.setInterval(() => {
      setDozing(Date.now() - lastActivity.current > IDLE_MS);
    }, 1000);
    return () => window.clearInterval(id);
  }, [reduced]);

  // Irregular blink, so it never reads as a metronome.
  useEffect(() => {
    if (reduced || dozing) return;
    let cancelled = false;

    const loop = () => {
      const delay = 2600 + Math.random() * 3400;
      blinkTimer.current = window.setTimeout(() => {
        if (cancelled) return;
        setBlinking(true);
        window.setTimeout(() => {
          if (!cancelled) setBlinking(false);
        }, BLINK_MS);
        loop();
      }, delay);
    };

    loop();
    return () => {
      cancelled = true;
      if (blinkTimer.current) window.clearTimeout(blinkTimer.current);
    };
  }, [reduced, dozing]);

  // Rotate the speech line.
  useEffect(() => {
    if (reduced) return;
    const id = window.setInterval(() => setLine((n) => (n + 1) % LINES.length), LINE_MS);
    return () => window.clearInterval(id);
  }, [reduced]);

  useEffect(() => {
    return () => {
      if (squashTimer.current) window.clearTimeout(squashTimer.current);
    };
  }, []);

  const poke = useCallback(() => {
    lastActivity.current = Date.now();
    setDozing(false);
    setSquash(true);
    setLine((n) => (n + 1) % LINES.length);
    if (squashTimer.current) window.clearTimeout(squashTimer.current);
    squashTimer.current = window.setTimeout(() => setSquash(false), 240);
  }, []);

  const closed = blinking || dozing;
  const gazeX = reduced ? 0 : gaze.x;
  const gazeY = reduced ? 0 : gaze.y;
  const tiltX = -gazeY * 0.7;
  const tiltY = gazeX * 0.7;

  return (
    <div className={`relative flex flex-col items-center ${className}`}>
      {/* Speech line. Read via aria-describedby, not a live region: an
          auto-rotating polite region would interrupt a screen reader every 7s. */}
      <div
        id={BUBBLE_ID}
        className="relative z-10 mb-4 max-w-[240px] rounded-2xl rounded-br-md border border-white/10 bg-white px-3.5 py-2 text-center text-[13px] font-medium leading-snug text-[#08101f] shadow-[0_18px_40px_-18px_rgba(47,123,255,0.65)]"
      >
        {LINES[line]}
      </div>

      <button
        type="button"
        onClick={poke}
        aria-label="Flop, the Flopram mascot. Activate for another line."
        aria-describedby={BUBBLE_ID}
        className="flopram-mascot-button relative block w-[220px] cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-4 focus-visible:ring-offset-[#05060a] sm:w-[264px]"
        style={{
          transform: `perspective(900px) rotateX(${tiltX}deg) rotateY(${tiltY}deg) scaleX(${squash ? 1.05 : 1}) scaleY(${squash ? 0.92 : 1})`,
        }}
      >
        <svg
          id="flop-mascot"
          viewBox="0 0 320 320"
          className="h-auto w-full overflow-visible"
          aria-hidden="true"
          focusable="false"
        >
          <defs>
            <linearGradient id="flop-body" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#5b93ff" />
              <stop offset="52%" stopColor="#2f7bff" />
              <stop offset="100%" stopColor="#1a4fb4" />
            </linearGradient>
            <linearGradient id="flop-letter" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="100%" stopColor="#e6eeff" />
            </linearGradient>
            <radialGradient id="flop-shadow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#2f7bff" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#2f7bff" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* floor glow */}
          <ellipse cx="160" cy="296" rx="104" ry="16" fill="url(#flop-shadow)" />

          {/* body */}
          <circle cx="160" cy="156" r="118" fill="url(#flop-body)" />
          <circle cx="160" cy="156" r="118" fill="none" stroke="#8db4ff" strokeOpacity="0.4" strokeWidth="2" />

          {/* rim light, echoing the logo's sweep */}
          <path
            d="M66 100a118 118 0 0 1 62-58"
            fill="none"
            stroke="#ffffff"
            strokeOpacity="0.38"
            strokeWidth="9"
            strokeLinecap="round"
          />

          {/* the F */}
          <path d="M86 104h98v34h-62v26h50v32h-50v48H86z" fill="url(#flop-letter)" />

          {/* face */}
          {closed ? (
            <>
              <rect x="191" y="121" width="30" height="7" rx="3.5" fill="#0b1830" />
              <rect x="227" y="121" width="30" height="7" rx="3.5" fill="#0b1830" />
            </>
          ) : (
            <>
              <ellipse cx="206" cy="124" rx="17" ry="18" fill="#ffffff" />
              <ellipse cx="242" cy="124" rx="17" ry="18" fill="#ffffff" />
              <circle cx={206 + gazeX} cy={124 + gazeY} r="7.5" fill="#0b1830" />
              <circle cx={242 + gazeX} cy={124 + gazeY} r="7.5" fill="#0b1830" />
              <circle cx={208.5 + gazeX} cy={120.5 + gazeY} r="2.4" fill="#ffffff" opacity="0.9" />
              <circle cx={244.5 + gazeX} cy={120.5 + gazeY} r="2.4" fill="#ffffff" opacity="0.9" />
            </>
          )}

          {dozing ? (
            <ellipse cx="230" cy="180" rx="6" ry="7" fill="#0b1830" opacity="0.9" />
          ) : (
            <path
              d="M216 176c9 9 20 9 29 0"
              fill="none"
              stroke="#0b1830"
              strokeOpacity="0.85"
              strokeWidth="5"
              strokeLinecap="round"
            />
          )}
        </svg>
      </button>

      {/* idle "z"s */}
      {dozing && (
        <div aria-hidden className="pointer-events-none absolute right-4 top-6 select-none">
          {[0, 1, 2].map((n) => (
            <span
              key={n}
              className="animate-z-rise absolute right-0 text-sm font-semibold text-brand-300"
              style={{ animationDelay: `${n * 0.85}s`, top: `${n * -10}px` }}
            >
              z
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
