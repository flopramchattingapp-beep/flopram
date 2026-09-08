"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import jsQR from "jsqr";
import { X, Flashlight, FlashlightOff, Loader2 } from "lucide-react";

interface QRScannerProps {
  onDecode: (text: string) => void;
  onClose: () => void;
}

/**
 * Live camera QR scanner (primary device scans the companion's code).
 * Uses getUserMedia + jsQR frame decoding — works on web, Capacitor
 * Android/iOS WebViews (CAMERA permission is already declared) and Tauri
 * with a camera. No native plugin required.
 */
export default function QRScanner({ onDecode, onClose }: QRScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);
  const streamRef = useRef<MediaStream | null>(null);
  const doneRef = useRef(false);
  const onDecodeRef = useRef(onDecode);
  onDecodeRef.current = onDecode;
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);

  const stop = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("unsupported");
        }
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: "environment" },
            audio: false,
          });
        } catch {
          // No rear camera (desktops): fall back to any camera.
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
        const track = stream.getVideoTracks()[0];
        try {
          const caps = (track?.getCapabilities?.() as any) || {};
          setTorchSupported(!!caps.torch);
        } catch {}
        if (!cancelled) setStarting(false);

        const canvas = canvasRef.current;
        const ctx = canvas?.getContext("2d", { willReadFrequently: true });
        const tick = () => {
          if (cancelled || doneRef.current) return;
          const v = videoRef.current;
          if (v && canvas && ctx && v.readyState === v.HAVE_ENOUGH_DATA && v.videoWidth > 0) {
            const scale = Math.min(1, 640 / v.videoWidth);
            const w = Math.floor(v.videoWidth * scale);
            const h = Math.floor(v.videoHeight * scale);
            if (canvas.width !== w || canvas.height !== h) {
              canvas.width = w;
              canvas.height = h;
            }
            ctx.drawImage(v, 0, 0, w, h);
            try {
              const img = ctx.getImageData(0, 0, w, h);
              const found = jsQR(img.data, w, h, { inversionAttempts: "attemptBoth" });
              if (found?.data) {
                doneRef.current = true;
                stop();
                onDecodeRef.current(found.data);
                return;
              }
            } catch {}
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch (err: any) {
        if (cancelled) return;
        setStarting(false);
        setError(
          err?.name === "NotAllowedError"
            ? "Camera permission denied. Allow camera access, or type the code manually."
            : "No camera available on this device. Type the code manually instead."
        );
      }
    })();
    return () => {
      cancelled = true;
      stop();
    };
  }, [stop]);

  const toggleTorch = async () => {
    try {
      const track = streamRef.current?.getVideoTracks()[0] as any;
      if (!track?.applyConstraints) return;
      await track.applyConstraints({ advanced: [{ torch: !torchOn }] });
      setTorchOn((v) => !v);
    } catch {}
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black flex flex-col" role="dialog" aria-label="Scan QR code">
      <div className="safe-area-top flex items-center gap-2 px-2 py-2 bg-black/70 relative z-10">
        <button
          onClick={() => { stop(); onClose(); }}
          aria-label="Close scanner"
          className="w-9 h-9 rounded-full flex items-center justify-center text-white active:scale-95"
        >
          <X className="w-5 h-5" />
        </button>
        <span className="text-white font-semibold text-[17px]">Scan to link device</span>
        {torchSupported && !error && (
          <button
            onClick={toggleTorch}
            aria-label="Toggle flashlight"
            className="ml-auto w-9 h-9 rounded-full flex items-center justify-center text-white active:scale-95"
          >
            {torchOn ? <FlashlightOff className="w-5 h-5" /> : <Flashlight className="w-5 h-5" />}
          </button>
        )}
      </div>

      <div className="relative flex-1 min-h-0 overflow-hidden">
        {!error && (
          <video ref={videoRef} playsInline muted autoPlay className="absolute inset-0 w-full h-full object-cover" />
        )}
        <canvas ref={canvasRef} className="hidden" />

        {starting && !error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black">
            <Loader2 className="w-8 h-8 text-white animate-spin" />
            <p className="text-white/60 text-sm">Starting camera…</p>
          </div>
        )}

        {error ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-8 text-center bg-black">
            <p className="text-white text-sm">{error}</p>
            <button
              onClick={() => { stop(); onClose(); }}
              className="mt-2 px-6 py-2.5 rounded-full bg-white text-black text-sm font-medium"
            >
              Enter code manually
            </button>
          </div>
        ) : (
          !starting && (
            <div className="absolute inset-0 pointer-events-none">
              <div className="absolute inset-0 bg-black/50" style={{ clipPath: "polygon(0 0, 100% 0, 100% 22%, 0 22%, 0 78%, 100% 78%, 100% 100%, 0 100%)" }} />
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-56 h-56">
                <span className="absolute top-0 left-0 w-10 h-10 border-t-4 border-l-4 border-emerald-400 rounded-tl-xl" />
                <span className="absolute top-0 right-0 w-10 h-10 border-t-4 border-r-4 border-emerald-400 rounded-tr-xl" />
                <span className="absolute bottom-0 left-0 w-10 h-10 border-b-4 border-l-4 border-emerald-400 rounded-bl-xl" />
                <span className="absolute bottom-0 right-0 w-10 h-10 border-b-4 border-r-4 border-emerald-400 rounded-br-xl" />
                <span className="absolute left-2 right-2 top-1/2 h-0.5 bg-emerald-400/80 animate-pulse" />
              </div>
              <p className="absolute bottom-10 left-0 right-0 text-center text-white/80 text-sm px-8">
                Point at the QR code on the new device
              </p>
            </div>
          )
        )}
      </div>
    </div>
  );
}
