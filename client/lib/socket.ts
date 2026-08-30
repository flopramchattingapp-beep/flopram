import { io, Socket } from "socket.io-client";

function isHttpsContext(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.protocol === "https:";
}

function getSocketUrl(): string {
  if (typeof window === "undefined") return "http://localhost:4000";
  const envUrl = process.env.NEXT_PUBLIC_SOCKET_URL;
  if (envUrl && envUrl !== "http://localhost:4000") return envUrl;
  if (isHttpsContext()) return window.location.origin;
  return `http://${window.location.hostname}:4000`;
}

let socket: Socket | null = null;

export const getSocket = (token?: string): Socket => {
  if (!socket && token) {
    socket = io(getSocketUrl(), {
      auth: { token },
      transports: isHttpsContext() ? ["polling", "websocket"] : ["websocket", "polling"],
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