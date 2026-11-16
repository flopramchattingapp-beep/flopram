"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { RefreshCw, MonitorSmartphone, Loader2 } from "lucide-react";
import { authApi } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import Logo from "@/components/Logo";

interface Ticket {
  ticketId: string;
  code: string;
  qrPayload: string;
  expiresAt: string;
}

function detectPlatform(): string {
  if (typeof window === "undefined") return "web";
  if ((window as any).__TAURI__) return "desktop";
  if ((window as any).Capacitor?.isNativePlatform?.()) return "android";
  if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return "mobile";
  return "web";
}

function companionLabel(): string {
  switch (detectPlatform()) {
    case "desktop": return "Desktop";
    case "android": return "Android";
    case "mobile": return "Mobile";
    default: return "Web";
  }
}

function formatCountdown(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Companion-side device linking (WhatsApp-style "link as companion").
 * Shows a QR + manual code issued by the server, polls for approval
 * from the primary (email) account, then signs in with the scoped
 * companion credential. No password ever touches this device.
 */
export default function LinkDevicePanel() {
  const router = useRouter();
  const { linkDevice } = useAuth();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const pollRef = useRef<NodeJS.Timeout | null>(null);

  const stopPolling = () => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = null;
  };

  useEffect(() => stopPolling, []);

  const requestTicket = useCallback(async () => {
    setLoading(true);
    setError("");
    setDenied(false);
    stopPolling();
    try {
      const t = (await authApi.pairRequest({
        deviceName: `${companionLabel()} companion`,
        platform: detectPlatform(),
      })) as Ticket;
      setTicket(t);
      pollRef.current = setInterval(async () => {
        try {
          const res: any = await authApi.pairStatus(t.ticketId, t.code);
          if (res.status === "approved" && res.token && res.user) {
            stopPolling();
            linkDevice(res.token, res.user);
            router.replace("/chat");
          } else if (res.status === "denied") {
            stopPolling();
            setDenied(true);
          } else if (res.status === "expired" || res.status === "consumed") {
            stopPolling();
            setError(
              res.status === "consumed"
                ? "This code was already used. Get a new one."
                : "Code expired. Get a new one."
            );
            setTicket(null);
          }
        } catch {
          // Transient network blip: keep polling until expiry.
        }
      }, 2000);
    } catch (err: any) {
      setError(err?.message || "Could not create a link code. Try again.");
    } finally {
      setLoading(false);
    }
  }, [linkDevice, router]);

  useEffect(() => {
    requestTicket();
  }, [requestTicket]);

  useEffect(() => {
    if (!ticket) return;
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, [ticket]);

  const remaining = ticket ? new Date(ticket.expiresAt).getTime() - now : 0;

  return (
    <div className="w-full max-w-sm mx-4">
      <div className="text-center mb-6">
        <div className="flex justify-center mb-3">
          <Logo size="lg" />
        </div>
        <p className="text-gray-400 text-sm flex items-center justify-center gap-2">
          <MonitorSmartphone className="w-4 h-4" /> Link as a companion device
        </p>
        <p className="text-gray-500 text-xs mt-1">
          Approve on your primary device — no password needed here
        </p>
      </div>

      {error && <p className="text-red-400 text-sm text-center mb-4">{error}</p>}
      {denied && (
        <p className="text-amber-400 text-sm text-center mb-4">
          Linking was declined on your other device.
        </p>
      )}

      {!ticket && error ? (
        // Failed to fetch a code: offer a retry instead of an eternal
        // spinner (which previously ran alongside the error message).
        <div className="flex flex-col items-center gap-3 py-8">
          <MonitorSmartphone className="w-8 h-8 text-gray-600" />
          <p className="text-gray-500 text-xs text-center px-6">
            {error}
          </p>
        </div>
      ) : !ticket || loading ? (
        <div className="flex flex-col items-center gap-3 py-8">
          <Loader2 className="w-8 h-8 text-green-500 animate-spin" />
          <p className="text-gray-500 text-xs">Generating secure link code…</p>
        </div>
      ) : (
        <div className="flex flex-col items-center">
          <div className="bg-white p-4 rounded-2xl shadow-lg">
            <QRCodeSVG value={ticket.qrPayload} size={200} level="M" />
          </div>
          <p className="text-white font-mono text-2xl tracking-[0.2em] mt-4">{ticket.code}</p>
          <p className="text-gray-500 text-xs mt-1 tabular-nums">
            Expires in {formatCountdown(remaining)} • waiting for approval…
          </p>
          <div className="flex items-center gap-1.5 mt-3">
            <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
            <span className="text-gray-500 text-xs">Enter the code in Settings → Linked Devices on your main device</span>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={requestTicket}
        disabled={loading}
        className="w-full mt-6 py-2.5 bg-gray-800 text-gray-300 rounded-lg font-medium hover:bg-gray-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
      >
        <RefreshCw className="w-4 h-4" />
        Get a new code
      </button>
    </div>
  );
}
