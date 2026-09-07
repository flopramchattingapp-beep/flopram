import { io, Socket } from "socket.io-client";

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

export const getSocket = (token?: string): Socket => {
  if (!socket && token) {
    socket = io(getSocketUrl(), {
      auth: { token },
      transports: isNativeApp() || isHttpsContext() ? ["polling", "websocket"] : ["websocket", "polling"],
    });
  }
  return socket!;
};

export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
};