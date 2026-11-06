/**
 * Shared WebRTC audio helpers for 1:1 and group calls.
 *
 * Two mobile-critical fixes live here:
 * 1. Mic processing constraints (echo cancellation, noise suppression,
 *    auto gain) so the far side receives a normalized, louder signal.
 * 2. Receiver-side loudness boost: remote streams are routed through a
 *    GainNode + compressor (~1.7x) because phone earpieces / quiet mics
 *    otherwise make the other side barely audible. Falls back to plain
 *    element playback whenever WebAudio is unavailable or suspended, so
 *    this can never produce silence — and never double-plays.
 */

export const MIC_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

export const FRONT_CAMERA_CONSTRAINTS: MediaTrackConstraints = {
  facingMode: { ideal: "user" },
};

let outCtx: AudioContext | null = null;
const boosted = new Set<string>();

function getCtx(): AudioContext | null {
  try {
    if (!outCtx) {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return null;
      outCtx = new AC();
    }
    if (outCtx.state === "suspended") {
      // Try to resume now — if it stays suspended the caller must
      // fall back to element playback, but the next user gesture
      // (tap on mute/speaker) will retry via resumeRemoteLoud().
      void outCtx.resume().catch(() => {});
      if (outCtx.state === "suspended") return null;
    }
    return outCtx;
  } catch {
    return null;
  }
}

export function resumeRemoteLoud(): void {
  try {
    if (outCtx?.state === "suspended") void outCtx.resume().catch(() => {});
  } catch {}
  try {
    if (typeof window !== "undefined") window.dispatchEvent(new Event("flopram:resume-remote-audio"));
  } catch {}
}

/**
 * Play a remote stream loudly. Returns true when the boost path owns
 * playback — the caller MUST then keep its <audio>/<video> element muted
 * (video still renders). Returns false when the caller should play the
 * stream through the element itself (fallback, never silent).
 */
export function playRemoteLoud(stream: MediaStream, key: string, gainValue = 1.7): boolean {
  try {
    if (!stream.getAudioTracks().some((track) => track.readyState === "live")) return false;
    if (boosted.has(key)) return true;
    const ctx = getCtx();
    if (!ctx) return false;
    const src = ctx.createMediaStreamSource(stream);
    const gain = ctx.createGain();
    gain.gain.value = gainValue;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 12;
    comp.ratio.value = 6;
    src.connect(gain);
    gain.connect(comp);
    comp.connect(ctx.destination);
    boosted.add(key);
    return true;
  } catch {
    return false;
  }
}

export function stopRemoteLoud() {
  boosted.clear();
  try {
    void outCtx?.close().catch(() => {});
  } catch {}
  outCtx = null;
}
