"use client";

import { useEffect, useMemo, useRef, useState } from "react";

/**
 * Flopram buddy — the app's mascot, modeled on the glossy black blob with
 * big cartoon eyes. Built entirely with SVG + CSS (no 3D library, so the
 * APK stays light and the first paint is instant).
 *
 * Interactivity:
 *  - eyes track the pointer/finger anywhere on screen
 *  - blinks on a natural cadence
 *  - press: squash + eyebrows rise (delighted reaction)
 *  - double-tap: a cheeky wink
 *  - birthday: on the user's account anniversary (real data — createdAt)
 *    the buddy wears a party hat with confetti all day
 *  - idle: gentle float + breathing
 */

type Mood = "idle" | "excited" | "wink";

export default function FlopramBuddy({
  size = 240,
  birthday,
}: {
  size?: number;
  /** The user's account-anniversary date (ISO). MM/DD match = party mode. */
  birthday?: string | null;
}) {
  const [gaze, setGaze] = useState({ x: 0, y: 0 });
  const [pressed, setPressed] = useState(false);
  const [mood, setMood] = useState<Mood>("idle");
  const moodTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTap = useRef(0);

  // Birthday mode: true when today matches the anniversary (month/day).
  const isBirthday = useMemo(() => {
    if (!birthday) return false;
    const d = new Date(birthday);
    if (isNaN(d.getTime())) return false;
    const now = new Date();
    return d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  }, [birthday]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight * 0.35;
      const dx = Math.max(-1, Math.min(1, (e.clientX - cx) / (window.innerWidth / 2)));
      const dy = Math.max(-1, Math.min(1, (e.clientY - cy) / (window.innerHeight / 2)));
      setGaze({ x: dx * 6, y: dy * 5 });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  useEffect(() => () => {
    if (moodTimer.current) clearTimeout(moodTimer.current);
  }, []);

  const react = (m: Mood, ms: number) => {
    setMood(m);
    if (moodTimer.current) clearTimeout(moodTimer.current);
    moodTimer.current = setTimeout(() => setMood("idle"), ms);
  };

  const onPress = () => {
    setPressed(true);
    // Double-tap (two taps within 320ms) earns a wink.
    const now = Date.now();
    if (now - lastTap.current < 320) {
      react("wink", 1100);
      lastTap.current = 0;
    } else {
      lastTap.current = now;
      react("excited", 900);
    }
  };
  const onRelease = () => setPressed(false);

  const effectiveMood: Mood = mood === "idle" && isBirthday ? "excited" : mood;

  // Blink: quick scale dip on the whole eyes group.
  const eyeStyle: React.CSSProperties = {
    transformOrigin: "100px 100px",
    animation: "flopramBlink 4.2s ease-in-out infinite",
  };

  return (
    <div
      className="select-none touch-manipulation"
      style={{ width: size, height: size * 1.18 }}
      onPointerDown={onPress}
      onPointerUp={onRelease}
      onPointerCancel={onRelease}
      onPointerLeave={onRelease}
      role="img"
      aria-label="Flopram buddy"
    >
      <style>{`
        @keyframes flopramBlink {
          0%, 93.5%, 100% { transform: scaleY(1); }
          95.5% { transform: scaleY(0.08); }
          97.5% { transform: scaleY(1); }
        }
        @keyframes flopramFloat {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-10px); }
        }
        @keyframes flopramGlint {
          0%, 100% { opacity: 0.85; }
          50% { opacity: 0.55; }
        }
        @keyframes flopramConfetti {
          0%, 100% { transform: translateY(0) rotate(0deg); opacity: 0.9; }
          50% { transform: translateY(-14px) rotate(28deg); opacity: 0.4; }
        }
      `}</style>
      <svg
        viewBox="0 0 200 236"
        width="100%"
        height="100%"
        style={{
          animation: "flopramFloat 5.5s ease-in-out infinite",
          transform: pressed ? "scale(0.94)" : "scale(1)",
          transition: "transform 180ms cubic-bezier(0.34,1.56,0.64,1)",
          filter: "drop-shadow(0 24px 40px rgba(0,0,0,0.55))",
        }}
      >
        <defs>
          <radialGradient id="fp-body" cx="38%" cy="28%" r="85%">
            <stop offset="0%" stopColor="#3a3f4d" />
            <stop offset="45%" stopColor="#1c202b" />
            <stop offset="100%" stopColor="#05060a" />
          </radialGradient>
          <radialGradient id="fp-eye" cx="40%" cy="35%" r="80%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="75%" stopColor="#f2f4f8" />
            <stop offset="100%" stopColor="#d9dee8" />
          </radialGradient>
          <linearGradient id="fp-brow" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#c9cfda" />
          </linearGradient>
        </defs>

        {/* Body: glossy blob */}
        <ellipse cx="100" cy="108" rx="80" ry="88" fill="url(#fp-body)" />
        {/* Rim light (right edge) */}
        <path
          d="M 158 45 A 80 88 0 0 1 168 120"
          fill="none"
          stroke="rgba(255,255,255,0.14)"
          strokeWidth="3"
          strokeLinecap="round"
        />
        {/* Specular glint */}
        <ellipse cx="66" cy="52" rx="26" ry="15" fill="rgba(255,255,255,0.30)"
          transform="rotate(-24 66 52)"
          style={{ animation: "flopramGlint 5.5s ease-in-out infinite" }} />
        <ellipse cx="82" cy="40" rx="9" ry="5" fill="rgba(255,255,255,0.22)"
          transform="rotate(-24 82 40)" />

        {/* Eyebrows: rise when excited */}
        <g
          style={{
            transform: effectiveMood === "excited" ? "translateY(-7px)" : "translateY(0)",
            transition: "transform 220ms cubic-bezier(0.34,1.56,0.64,1)",
          }}
        >
          <rect x="48" y="62" width="42" height="10" rx="5" fill="url(#fp-brow)"
            transform={`rotate(${-4 + gaze.x * -0.25} 69 67)`} />
          <rect x="110" y="62" width="42" height="10" rx="5" fill="url(#fp-brow)"
            transform={`rotate(${4 - gaze.x * -0.25} 131 67)`} />
          {/* tiny glint on the left brow, like the reference art */}
          <path d="M 52 62 l 10 0" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" opacity="0.9" />
        </g>

        {/* Eyes: blink group + gaze tracking */}
        <g style={eyeStyle}>
          <g style={{ transform: `translate(${gaze.x}px, ${gaze.y}px)`, transition: "transform 90ms linear" }}>
            <ellipse cx="72" cy="102" rx="17.5" ry="21" fill="url(#fp-eye)" />
            <ellipse cx="130" cy="102" rx="17.5" ry="21" fill="url(#fp-eye)" />
            {/* Wink: right pupil vanishes, replaced by a happy closed-lid arc */}
            {effectiveMood === "wink" ? (
              <path d="M 118 104 Q 130 96 142 104" stroke="#10131a" strokeWidth="4" fill="none" strokeLinecap="round" />
            ) : (
              <>
                <circle cx="74" cy="105" r="8" fill="#0b0e14" />
                <circle cx="132" cy="105" r="8" fill="#0b0e14" />
                <circle cx="71" cy="101" r="2.6" fill="#ffffff" opacity="0.95" />
                <circle cx="129" cy="101" r="2.6" fill="#ffffff" opacity="0.95" />
              </>
            )}
          </g>
        </g>

        {/* Mouth: smile; widens when excited */}
        <path
          d={
            effectiveMood === "excited"
              ? "M 84 148 Q 100 162 118 146"
              : "M 88 149 Q 100 157 113 149"
          }
          stroke="#e8ecf4"
          strokeWidth="4.5"
          fill="none"
          strokeLinecap="round"
          style={{ transition: "d 220ms ease" }}
        />

        {/* Birthday: party hat + confetti (account-anniversary mode) */}
        {isBirthday && (
          <g>
            <polygon points="100,8 118,44 82,44" fill="#2f7bff" />
            <polygon points="100,8 118,44 100,44" fill="#1d5fd6" />
            <circle cx="100" cy="8" r="5" fill="#22d3ee" />
            <polygon points="100,8 104,16 96,16" fill="#f472b6" />
            {[
              { x: 30, y: 60, c: "#f472b6", d: "0s" },
              { x: 168, y: 70, c: "#facc15", d: "0.6s" },
              { x: 20, y: 140, c: "#4ade80", d: "1.2s" },
              { x: 176, y: 150, c: "#38bdf8", d: "1.8s" },
              { x: 46, y: 200, c: "#fb923c", d: "2.4s" },
              { x: 156, y: 205, c: "#a78bfa", d: "3s" },
            ].map((p, i) => (
              <rect
                key={i}
                x={p.x}
                y={p.y}
                width="6"
                height="9"
                rx="1.5"
                fill={p.c}
                style={{
                  animation: `flopramConfetti 2.8s ${p.d} ease-in-out infinite`,
                }}
              />
            ))}
          </g>
        )}

        {/* Chin sheen */}
        <ellipse cx="100" cy="178" rx="34" ry="10" fill="rgba(255,255,255,0.05)" />
      </svg>
    </div>
  );
}
