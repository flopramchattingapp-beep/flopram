/**
 * Shared WebRTC audio helpers for 1:1 and group calls.
 *
 * Mobile-critical fixes live here:
 * 1. Mic processing constraints (echo cancellation, noise suppression,
 *    auto gain) so the far side receives a normalized, louder signal.
 * 2. Receiver-side loudness boost: remote streams are routed through a
 *    GainNode + compressor (~1.7x) because phone earpieces / quiet mics
 *    otherwise make the other side barely audible.
 *
 * The boost path is strictly fail-safe: it is only reported active while
 * the AudioContext is actually RUNNING. Android WebViews start an
 * AudioContext suspended until a user gesture, so routing audio into a
 * suspended graph is the classic "call is connected but silent" bug.
 * When the context is not running we return false and the caller plays the
 * stream through a plain <audio>/<video> element instead — never silence.
 *
 * `unlockCallAudio()` must be called from the tap that starts or accepts a
 * call. It creates/resumes the context and installs one-time retry hooks so
 * later taps or app foregrounding recover audio if Android suspended it.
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
type BoostNodes = {
  src: MediaStreamAudioSourceNode;
  gain: GainNode;
  comp: DynamicsCompressorNode;
};
const boosted = new Map<string, BoostNodes>();
let unlockHooksInstalled = false;

function getOrCreateCtx(): AudioContext | null {
  try {
    if (!outCtx) {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return null;
      outCtx = new AC();
    }
    return outCtx;
  } catch {
    return null;
  }
}

/** Only hand back a context that is truly running; never route into silence. */
function getRunningCtx(): AudioContext | null {
  try {
    const ctx = getOrCreateCtx();
    if (!ctx) return null;
    if (ctx.state === "running") return ctx;
    // Fire-and-forget resume; the caller falls back to element playback now
    // and a later effect/tap will promote the boost once it is running.
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    return (ctx.state as string) === "running" ? ctx : null;
  } catch {
    return null;
  }
}

/** Prime the audio pipeline with a silent buffer (Android/iOS unlock idiom). */
function primeCtx(ctx: AudioContext): void {
  try {
    const buffer = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    src.start(0);
  } catch {}
}

/**
 * Unlock/resume call audio. Call synchronously from a tap that starts or
 * accepts a call (and from any in-call control tap) so the AudioContext is
 * running before the remote track arrives.
 */
export function unlockCallAudio(): void {
  try {
    const ctx = getOrCreateCtx();
    if (!ctx) return;
    if (ctx.state !== "running") {
      void ctx.resume().catch(() => {});
    }
    primeCtx(ctx);
    installUnlockHooks();
  } catch {}
}

/** True when the boost path currently owns remote playback. */
export function isCallAudioRunning(): boolean {
  try {
    return !!outCtx && outCtx.state === "running";
  } catch {
    return false;
  }
}

function installUnlockHooks(): void {
  if (unlockHooksInstalled || typeof document === "undefined") return;
  unlockHooksInstalled = true;
  const retry = () => resumeRemoteLoud();
  document.addEventListener("pointerdown", retry, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) retry();
  });
}

/** Resume the boost context and ask call UIs to retry element playback. */
export function resumeRemoteLoud(): void {
  try {
    if (outCtx?.state === "suspended") void outCtx.resume().catch(() => {});
    if (outCtx && outCtx.state !== "running") void outCtx.resume().catch(() => {});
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
    if (boosted.has(key)) return isCallAudioRunning();
    const ctx = getRunningCtx();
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
    boosted.set(key, { src, gain, comp });
    return true;
  } catch {
    return false;
  }
}

/** Stop one boosted stream and tear down its WebAudio graph. */
export function stopRemoteLoudKey(key: string): void {
  const nodes = boosted.get(key);
  if (!nodes) return;
  try {
    nodes.src.disconnect();
    nodes.gain.disconnect();
    nodes.comp.disconnect();
  } catch {}
  boosted.delete(key);
}

export function stopRemoteLoud() {
  boosted.clear();
  try {
    if (outCtx && outCtx.state !== "closed") void outCtx.close().catch(() => {});
  } catch {}
  outCtx = null;
}
