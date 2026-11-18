import { io, Socket } from "socket.io-client";
import { setConnectionState } from "@/lib/keepAlive";

function isHttpsContext(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.protocol === "https:";
}

const RENDER_SOCKET_URL = "https://flopram.onrender.com";

function isNativeApp(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as any;
  return !!(w.Capacitor?.isNativePlatform?.() || w.__TAURI__);
}

function getSocketUrl(): string {
  if (typeof window === "undefined") return "http://localhost:4000";
  const envUrl = process.env.NEXT_PUBLIC_SOCKET_URL;
  if (envUrl && envUrl !== "http://localhost:4000") return envUrl;
  // Production: connect straight to the API host. Same-origin sockets go
  // through the Vercel /socket.io rewrite, whose trailing-slash 308 breaks
  // the WebSocket upgrade and orphans polling sessions (continuous 308/400s).
  // Native shells (Capacitor/Tauri) have no https origin, so they also go direct.
  if (isNativeApp() || isHttpsContext()) return RENDER_SOCKET_URL;
  return `http://${window.location.hostname}:4000`;
}

let socket: Socket | null = null;
let socketToken: string | null = null;

export const getSocket = (token?: string): Socket => {
  // Token changed (account switch, companion link, re-login): the cached
  // socket is authenticated with the old token, so drop it and reconnect
  // with the new one instead of sending as the wrong identity.
  if (socket && token && socketToken && token !== socketToken) {
    try { socket.disconnect(); } catch {}
    socket = null;
  }
  if (!socket && token) {
    socketToken = token;
    // Typed loosely: pingInterval/pingTimeout are valid engine.io options at
    // runtime but the published ManagerOptions type omits them.
    const opts: any = {
      auth: { token },
      transports: isNativeApp() || isHttpsContext() ? ["polling", "websocket"] : ["websocket", "polling"],
      // Detect dead connections fast: defaults (25s ping / 20s timeout)
      // let a half-open mobile socket sit "connected" for ~45s, so sends
      // queued into it hung until the ack timeout. Tighter liveness keeps
      // the connected flag truthful and the REST fallback quick.
      pingInterval: 10000,
      pingTimeout: 8000,
      reconnectionDelayMax: 5000,
    };
    socket = io(getSocketUrl(), opts);
    // Keep the Android foreground-service notice honest: it shows the REAL
    // connection state instead of a hardcoded "connected" claim.
    setConnectionState("connecting");
    socket.on("connect", () => setConnectionState("connected"));
    socket.on("disconnect", () => setConnectionState("offline"));
    socket.io.on("reconnect_attempt", () => setConnectionState("connecting"));
  }
  return socket!;
};

export const disconnectSocket = () => {
  if (socket) {
    try { socket.disconnect(); } catch {}
    socket = null;
  }
  socketToken = null;
};