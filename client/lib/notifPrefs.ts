"use client";

export interface NotifPrefs {
  banner: "always" | "app-open" | "never";
  taskbarBadge: "always" | "app-open" | "never";
  messages: boolean;
  groups: boolean;
  status: boolean;
  calls: boolean;
  previews: boolean;
  outgoingSound: boolean;
  ringtone: boolean;
  vibrate: boolean;
}

const KEY = "flopram_notif_prefs";

const DEFAULTS: NotifPrefs = {
  banner: "always",
  taskbarBadge: "always",
  messages: true,
  groups: true,
  status: true,
  calls: true,
  previews: true,
  outgoingSound: false,
  ringtone: true,
  vibrate: true,
};

export const getNotifPrefs = (): NotifPrefs => {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return DEFAULTS;
  }
};

export const setNotifPref = <K extends keyof NotifPrefs>(key: K, value: NotifPrefs[K]) => {
  if (typeof window === "undefined") return;
  const next = { ...getNotifPrefs(), [key]: value };
  localStorage.setItem(KEY, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent("flopram-notif-prefs"));
};

let audioCtx: AudioContext | null = null;

export const playOutgoingPing = () => {
  if (typeof window === "undefined") return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || (window as any).webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1320, audioCtx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.06, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.18);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.2);
  } catch {}
};

export const shouldShowBanner = (prefs: NotifPrefs): boolean => {
  if (prefs.banner === "never") return false;
  if (prefs.banner === "app-open") return true;
  return document.visibilityState !== "visible";
};

export const badgeEnabled = (prefs: NotifPrefs): boolean => {
  if (prefs.taskbarBadge === "never") return false;
  return true;
};

let unreadBadgeCount = 0;

export const bumpTaskbarBadge = () => {
  const prefs = getNotifPrefs();
  if (!badgeEnabled(prefs)) return;
  if (document.visibilityState === "visible") return;
  unreadBadgeCount += 1;
  document.title = `(${unreadBadgeCount}) Flopram`;
};

export const clearTaskbarBadge = () => {
  unreadBadgeCount = 0;
  document.title = "Flopram";
};

let ringCtx: AudioContext | null = null;

export function startRingtone(opts?: { sound?: boolean; vibrate?: boolean }): () => void {
  const sound = opts?.sound !== false;
  const vibrateOn = opts?.vibrate !== false;
  let stopped = false;
  try { ringCtx = ringCtx || new (window.AudioContext || (window as any).webkitAudioContext)(); } catch {}
  const beep = () => {
    if (stopped || !ringCtx) return;
    try {
      const o = ringCtx.createOscillator();
      const g = ringCtx.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(784, ringCtx.currentTime);
      setTimeout(() => { if (!stopped && ringCtx) o.frequency.setValueAtTime(988, ringCtx.currentTime); }, 350);
      g.gain.setValueAtTime(0.09, ringCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ringCtx.currentTime + 1);
      o.connect(g).connect(ringCtx.destination);
      o.start();
      o.stop(ringCtx.currentTime + 1.05);
    } catch {}
  };
  // Android WebViews start an AudioContext suspended until a user gesture.
  // Creating oscillators on a suspended context renders silence — this was
  // the "incoming call rings but there is no sound" regression. Resume the
  // context (and prime it with a silent buffer), then start the loop once
  // it is actually running.
  const ctx = ringCtx;
  if (ctx && ctx.state === "suspended") {
    ctx.resume().then(() => {
      if (stopped || !sound) return;
      try {
        const silent = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.start(0);
      } catch {}
      beep();
    }).catch(() => {});
  }
  if (sound && ringCtx) {
    beep();
    var iv = setInterval(beep, 1600);
  }
  if (vibrateOn && typeof navigator !== "undefined" && navigator.vibrate) {
    try { navigator.vibrate([500, 250, 500, 250, 800]); } catch {}
    var vibIv = setInterval(() => { try { navigator.vibrate([500, 250, 500, 250, 800]); } catch {} }, 2600);
  }
  return () => {
    stopped = true;
    if (typeof iv !== "undefined") clearInterval(iv);
    if (typeof vibIv !== "undefined") clearInterval(vibIv);
    try { navigator.vibrate && navigator.vibrate(0); } catch {}
  };
}
