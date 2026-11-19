import { dedupedFetch, setCache, invalidate } from "./cache";

const RENDER_API = "https://flopram.onrender.com";
const VERCEL_API = "https://flopram.vercel.app";

function isCapacitorRuntime(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as any;
  return !!w.Capacitor?.isNativePlatform?.();
}
function isTauriRuntime(): boolean {
  if (typeof window === "undefined") return false;
  return !!(window as any).__TAURI__;
}
function isNativeRuntime(): boolean {
  return isCapacitorRuntime() || isTauriRuntime();
}

/**
 * Short, quiet sign-in/register failure line. Server-answered errors
 * (wrong password, taken email) pass through untouched; network-level
 * failures collapse to one line — no diagnostic spam on auth screens.
 */
export function quietAuthError(err: any, verb: "sign in" | "create account" = "sign in"): string {
  const msg = String(err?.message || "");
  if (
    err instanceof TypeError ||
    /failed to fetch|networkerror|network request failed|unable to resolve host|no address associated|timeout|timed out|abort|load failed|offline/i.test(msg)
  ) {
    return `Couldn't ${verb}. Try again.`;
  }
  return msg || `Couldn't ${verb}. Try again.`;
}

export function requestErrorMessage(err: unknown, fallback: string): string {
  const message = err instanceof Error ? err.message : String(err || "");
  if (
    err instanceof TypeError ||
    /failed to fetch|networkerror|network request failed|unable to resolve host|no address associated|timeout|timed out|abort|load failed|xhr poll error/i.test(
      message,
    )
  ) {
    return "Could not reach Flopram. Check your connection and try again.";
  }
  return message || fallback;
}

/** Last host that answered, for diagnostics ("which route works"). */
let lastWorkingHost: string | null = null;
export function getLastWorkingHost(): string | null {
  return lastWorkingHost;
}

export function getApiHost(): string {
  if (lastWorkingHost) return lastWorkingHost;
  try {
    return new URL(API_BASE || window.location.origin).host;
  } catch {
    return "same-origin";
  }
}
function noteWorkingHost(url: string) {
  try {
    lastWorkingHost = new URL(url).host;
  } catch {}
}

interface FetchLike {
  ok: boolean;
  status: number;
  json: () => Promise<any>;
}

async function webFetch(url: string, init: RequestInit, timeoutMs: number): Promise<FetchLike> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(new Error("TimeoutError")), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    noteWorkingHost(url);
    return res as FetchLike;
  } finally {
    clearTimeout(t);
  }
}

/**
 * Native-stack fetch via the Capacitor HTTP bridge (OkHttp). Last resort
 * when the WebView's own stack fails (e.g. an outdated System WebView with
 * an old TLS stack while the system browser is fine). JSON only — binary
 * uploads stay on the WebView path, which handles them reliably.
 */
async function bridgeFetch(url: string, init: RequestInit): Promise<FetchLike> {
  const { CapacitorHttp } = await import("@capacitor/core");
  const headers = { ...(init.headers as Record<string, string>) };
  let data: any = init.body;
  if (typeof data === "string" && (headers["Content-Type"] || "").includes("application/json")) {
    try {
      data = JSON.parse(data);
    } catch {}
  }
  const r = await CapacitorHttp.request({
    url,
    method: (init.method || "GET").toUpperCase(),
    headers,
    data,
    connectTimeout: 10000,
    readTimeout: 15000,
  });
  noteWorkingHost(url);
  const payload =
    typeof r.data === "string"
      ? (() => {
          try {
            return JSON.parse(r.data);
          } catch {
            return {};
          }
        })()
      : r.data ?? {};
  return {
    ok: r.status >= 200 && r.status < 300,
    status: r.status,
    json: async () => payload,
  };
}

const API_BASE = (() => {
  // Capacitor phones reach Vercel reliably (APK downloads prove it) while
  // direct Render connections fail on some devices/networks — so the phone
  // app uses the same Vercel rewrite path as the web app. This must win
  // over the baked-in build env (CI sets NEXT_PUBLIC_API_URL to Render).
  if (isCapacitorRuntime()) return VERCEL_API;
  const env = process.env.NEXT_PUBLIC_API_URL || "";
  if (env) return env;
  if (isTauriRuntime()) return RENDER_API;
  return "";
})();
const API_URL = `${API_BASE}/api`;

async function fetchApi(path: string, options: RequestInit = {}) {
  const method = (options.method || "GET").toUpperCase();
  const cacheKey = `API:${path}`;
  const isGet = method === "GET" && !(options.body instanceof FormData);

  const doFetch = async () => {
    const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(options.headers as Record<string, string>),
    };
    if (token) headers["Authorization"] = `Bearer ${token}`;

    if (options.body instanceof FormData) {
      delete headers["Content-Type"];
    }

    // Native shells have no same-origin rewrite — API_BASE is absolute there.
    // Uploads (FormData) bypass the Vercel proxy and go straight to Render:
    // Vercel caps proxied request bodies (~4.5MB) far below our 50MB limit.
    const isForm = options.body instanceof FormData;
    const baseUrl =
      !API_BASE && isNativeRuntime()
        ? isCapacitorRuntime()
          ? VERCEL_API
          : RENDER_API
        : API_BASE;
    const primaryHost =
      isForm && isCapacitorRuntime() ? RENDER_API : baseUrl;
    // Capacitor fallback hosts: if the primary host is unreachable from the
    // device (DNS/filtering varies per network), retry once on the other
    // host. Safe for GETs and login (credential check, no strict state).
    // Uploads (FormData) also retry once on network failure only — a failed
    // request never stored anything, while without fallback photo/video
    // uploads are dead on networks where direct Render access fails.
    // (Vercel caps proxied bodies ~4.5MB, so huge files still need Render.)
    // Never auto-retried: other mutations (duplicates).
    const fallbackHost =
      isCapacitorRuntime() && (isGet || path === "/auth/login" || isForm)
        ? primaryHost === VERCEL_API
          ? RENDER_API
          : VERCEL_API
        : null;
    const buildUrl = (host: string) => `${host}/api${path}`;
    const isNetworkError = (e: any) =>
      e instanceof TypeError ||
      /failed to fetch|networkerror|network request failed|unable to resolve host|no address associated|timeout|timed out|abort|load failed/i.test(
        String(e?.message || e?.name || "")
      );
    let res: FetchLike;
    try {
      res = isCapacitorRuntime() && !isForm
        ? await webFetch(buildUrl(primaryHost), { ...options, headers }, 15000)
        : await fetch(buildUrl(primaryHost), { ...options, headers });
    } catch (err) {
      if (!isNetworkError(err)) throw err;
      if (fallbackHost) {
        // Same WebView stack, other host.
        await new Promise((r) => setTimeout(r, 800));
        try {
          res = isCapacitorRuntime() && !isForm
            ? await webFetch(buildUrl(fallbackHost), { ...options, headers }, 15000)
            : await fetch(buildUrl(fallbackHost), { ...options, headers });
        } catch (err2) {
          if (!isNetworkError(err2)) throw err2;
          // Last resort on phones: the native HTTP stack (independent
          // TLS/DNS from the WebView — covers outdated System WebViews).
          if (isCapacitorRuntime() && !isForm) {
            try {
              res = await bridgeFetch(buildUrl(primaryHost), { ...options, headers });
            } catch {
              throw err;
            }
          } else throw err;
        }
      } else if (isGet) {
        // Network-level failure (offline, waking radio, transient DNS):
        // retry idempotent GETs once after a short pause.
        await new Promise((r) => setTimeout(r, 1200));
        res = (await fetch(buildUrl(primaryHost), { ...options, headers })) as FetchLike;
      } else {
        throw err;
      }
    }

    if (res.status === 401) {
      // Transient 401s (Render restarts, deploy windows) used to wipe the
      // saved session and dump users back to the welcome page. Before
      // destroying the session, confirm with a dedicated /auth/me probe;
      // only a probe that also returns 401 means the token is really bad.
      const requestPath = new URL(buildUrl(primaryHost), window.location.href).pathname;
      const isAuthCheck = requestPath.endsWith("/auth/me");
      if (!isAuthCheck) {
        let probeStatus = 0;
        try {
          const probe = await webFetch(
            buildUrl(primaryHost).replace(/\/api\/.*$/, "/api/auth/me"),
            { headers },
            10000
          );
          probeStatus = probe.status;
        } catch {
          // Probe failed at the network level: server is flapping. Keep the
          // session — a hard sign-out on a connection that is down helps
          // nobody — and surface the original error to the caller.
          const err: any = new Error("Unauthorized");
          err.transient401 = true;
          throw err;
        }
        if (probeStatus !== 401) {
          const err: any = new Error("Unauthorized");
          err.transient401 = true;
          throw err;
        }
      }
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      window.location.href = "/login";
      throw new Error("Unauthorized");
    }

    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: "Request failed" }));
      const e: any = new Error(err.error || "Request failed");
      // Preserve paywall metadata so UI can offer an upgrade path.
      if (err.upgrade) {
        e.upgrade = true;
        e.requiredTier = err.requiredTier;
        e.currentTier = err.currentTier;
      }
      if (res.status === 413 && err.upgrade) {
        e.upgrade = true;
        e.requiredTier = err.requiredTier;
      }
      throw e;
    }

    return res.json();
  };

  if (isGet) {
    return dedupedFetch(cacheKey, doFetch);
  }

  // Mutations: run immediately, then invalidate related caches for fresh revalidate
  const result = await doFetch();
  // Smart invalidation - keep it granular for instant reuse elsewhere
  if (path.startsWith("/chats")) invalidate("/chats");
  else if (path.startsWith("/messages")) invalidate("/messages");
  else if (path.startsWith("/channels")) invalidate("/channels");
  else if (path.startsWith("/communities")) invalidate("/communities");
  else if (path.startsWith("/statuses")) invalidate("/statuses");
  else if (path.startsWith("/calls")) invalidate("/calls");
  else if (path.startsWith("/ghost")) invalidate("/ghost");
  else {
    const prefix = "/" + path.split("/")[1];
    if (prefix && prefix !== "/") invalidate(prefix);
  }
  return result;
}

export const authApi = {
  register: (data: { username: string; email: string; password: string; phone?: string }) =>
    fetchApi("/auth/register", { method: "POST", body: JSON.stringify(data) }),
  login: (data: { email: string; password: string }) =>
    fetchApi("/auth/login", { method: "POST", body: JSON.stringify(data) }),
  me: () => fetchApi("/auth/me"),
  uploadAvatar: (formData: FormData) =>
    fetchApi("/auth/avatar", { method: "PUT", body: formData }),
  updateProfile: (data: {
    username?: string; phone?: string; showReadReceipts?: boolean; theme?: string;
    lastSeenVisibility?: string; profilePicVisibility?: string; aboutVisibility?: string;
    statusVisibility?: string; defaultDisappearingDuration?: number; groupsVisibility?: string;
    blockedUsers?: string; protectIpInCalls?: boolean; linkPreviewsDisabled?: boolean;
    customStatus?: string | null;
  }) =>
    fetchApi("/auth/profile", { method: "PUT", body: JSON.stringify(data) }),
  setSecurityNotifications: (enabled: boolean) =>
    fetchApi("/auth/security/notifications", { method: "PUT", body: JSON.stringify({ enabled }) }),
  setTwoFactor: (data: { enabled: boolean; pin?: string; recoveryEmail?: string }) =>
    fetchApi("/auth/security/two-factor", { method: "PUT", body: JSON.stringify(data) }),
  verifyTwoFactor: (userId: string, pin: string) =>
    fetchApi("/auth/security/two-factor/verify", { method: "POST", body: JSON.stringify({ userId, pin }) }),
  changeNumber: (phone: string) =>
    fetchApi("/auth/security/change-number", { method: "PUT", body: JSON.stringify({ phone }) }),
  requestInfo: () => fetchApi("/auth/security/request-info"),
  deleteAccount: () => fetchApi("/auth/account", { method: "DELETE" }),
  setAppLock: (enabled: boolean, pin?: string) =>
    fetchApi("/auth/app-lock", { method: "PUT", body: JSON.stringify({ enabled, pin }) }),
  verifyAppLock: (email: string, pin: string) =>
    fetchApi("/auth/app-lock/verify", { method: "POST", body: JSON.stringify({ email, pin }) }),
  getDevices: () => fetchApi("/auth/devices"),
  revokeDevice: (id: string) => fetchApi(`/auth/devices/${id}`, { method: "DELETE" }),
  pairRequest: (data: { deviceName?: string; platform?: string }) =>
    fetchApi("/devices/pair/request", { method: "POST", body: JSON.stringify(data) }),
  pairStatus: (ticketId: string, code: string) =>
    fetchApi(`/devices/pair/status?ticket=${encodeURIComponent(ticketId)}&code=${encodeURIComponent(code)}`),
  pairApprove: (code: string) =>
    fetchApi("/devices/pair/approve", { method: "POST", body: JSON.stringify({ code }) }),
  pairDeny: (code: string) =>
    fetchApi("/devices/pair/deny", { method: "POST", body: JSON.stringify({ code }) }),
  syncContacts: (phones: string[]) =>
    fetchApi("/auth/contacts", { method: "POST", body: JSON.stringify({ phones }) }),
};

export const diagnosticsApi = {
  health: () => fetchApi("/health"),
};

export const chatsApi = {
  list: () => fetchApi("/chats"),
  get: (id: string) => fetchApi(`/chats/${id}`),
  create: (data: { participantId?: string; participantIds?: string[]; isGroup?: boolean; name?: string }) =>
    fetchApi("/chats", { method: "POST", body: JSON.stringify(data) }),
  /**
   * Transaction → chat context (Stage 15). Server verifies ownership,
   * derives the counterparty, and resolves (or creates) the existing
   * 1:1 DM — the ONLY client input is the transaction id. Returns the
   * chat plus a live context projection (current status included).
   */
  orderContext: (orderId: string) =>
    fetchApi("/chats/order-context", { method: "POST", body: JSON.stringify({ orderId }) }),
  bookingContext: (bookingId: string) =>
    fetchApi("/chats/booking-context", { method: "POST", body: JSON.stringify({ bookingId }) }),
  users: () => fetchApi("/chats/users"),
  updateGroup: (id: string, data: FormData | { name?: string; avatar?: string; description?: string; wallpaper?: string; disappearingMessagesDuration?: string; onlyAdminsSend?: boolean; onlyAdminsEdit?: boolean }) =>
    fetchApi(`/chats/${id}/group`, {
      method: "PUT",
      body: data instanceof FormData ? data : JSON.stringify(data),
      ...(data instanceof FormData ? {} : { headers: { "Content-Type": "application/json" } }),
    }),
  addMembers: (id: string, userIds: string[]) =>
    fetchApi(`/chats/${id}/members`, { method: "POST", body: JSON.stringify({ userIds }) }),
  removeMember: (chatId: string, userId: string) =>
    fetchApi(`/chats/${chatId}/members/${userId}`, { method: "DELETE" }),
  leave: (id: string) =>
    fetchApi(`/chats/${id}/leave`, { method: "POST" }),
  deleteGroup: (id: string) =>
    fetchApi(`/chats/${id}`, { method: "DELETE" }),
  deleteChat: (id: string) =>
    fetchApi(`/chats/${id}`, { method: "DELETE" }),
  tip: (recipientId: string, amount: number, note?: string) =>
    fetchApi(`/payments/tip`, { method: "POST", body: JSON.stringify({ recipientId, amount, note }) }),
  editHistory: (id: string) =>
    fetchApi(`/messages/${id}/edit-history`),
  generateInviteCode: (id: string) =>
    fetchApi(`/chats/${id}/invite-code`, { method: "POST" }),
  joinByInvite: (code: string) =>
    fetchApi(`/chats/join/${code}`, { method: "POST" }),
  setWallpaper: (id: string, wallpaper: string | null) =>
    fetchApi(`/chats/${id}/wallpaper`, { method: "PUT", body: JSON.stringify({ wallpaper }) }),
  mute: (id: string, isMuted: boolean) =>
    fetchApi(`/messages/mute/${id}`, { method: "PUT", body: JSON.stringify({ isMuted }) }),
  updateSettings: (id: string, data: { description?: string; onlyAdminsSend?: boolean; onlyAdminsEdit?: boolean }) =>
    fetchApi(`/chats/${id}/settings`, { method: "PUT", body: JSON.stringify(data) }),
  updateMemberRole: (chatId: string, userId: string, role: string) =>
    fetchApi(`/chats/${chatId}/members/${userId}/role`, { method: "PUT", body: JSON.stringify({ role }) }),
};

export const messagesApi = {
  search: (q: string, filters?: { dateFrom?: string; dateTo?: string; type?: string; senderId?: string }) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (filters?.dateFrom) params.set("dateFrom", filters.dateFrom);
    if (filters?.dateTo) params.set("dateTo", filters.dateTo);
    if (filters?.type) params.set("type", filters.type);
    if (filters?.senderId) params.set("senderId", filters.senderId);
    return fetchApi(`/messages/search?${params.toString()}`);
  },
  list: (chatId: string, q?: string, filters?: { dateFrom?: string; dateTo?: string; type?: string; senderId?: string }) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (filters?.dateFrom) params.set("dateFrom", filters.dateFrom);
    if (filters?.dateTo) params.set("dateTo", filters.dateTo);
    if (filters?.type) params.set("type", filters.type);
    if (filters?.senderId) params.set("senderId", filters.senderId);
    const qs = params.toString();
    return fetchApi(`/messages/${chatId}${qs ? `?${qs}` : ""}`);
  },
  send: (chatId: string, data: FormData | { text: string; replyToId?: string; quotedStatusId?: string; locationData?: string; contactData?: string; viewOnce?: boolean }) =>
    fetchApi(`/messages/${chatId}`, {
      method: "POST",
      body: data instanceof FormData ? data : JSON.stringify(data),
      ...(data instanceof FormData ? {} : { headers: { "Content-Type": "application/json" } }),
    }),
  edit: (id: string, text: string) =>
    fetchApi(`/messages/${id}/edit`, { method: "PUT", body: JSON.stringify({ text }) }),
  react: (id: string, emoji: string) =>
    fetchApi(`/messages/${id}/react`, { method: "PUT", body: JSON.stringify({ emoji }) }),
  delete: (id: string, mode: "everyone" | "me") =>
    fetchApi(`/messages/${id}?mode=${mode}`, { method: "DELETE" }),
  clearChat: (chatId: string) =>
    fetchApi(`/messages/clear/${chatId}`, { method: "DELETE" }),
  forward: (id: string, targetChatIds: string[]) =>
    fetchApi(`/messages/forward/${id}`, { method: "POST", body: JSON.stringify({ targetChatIds }) }),
  star: (id: string) =>
    fetchApi(`/messages/${id}/star`, { method: "PUT" }),
  starred: (userId: string) =>
    fetchApi(`/messages/starred/${userId}`),
  pin: (chatId: string, messageId: string | null) =>
    fetchApi(`/messages/pin/${chatId}/${messageId || "null"}`, { method: "PUT" }),
  getMedia: (chatId: string) =>
    fetchApi(`/messages/media/${chatId}`),
  exportChat: (chatId: string) =>
    fetchApi(`/messages/export/${chatId}`),
  createPoll: (chatId: string, question: string, options: string[]) =>
    fetchApi(`/messages/poll/${chatId}`, { method: "POST", body: JSON.stringify({ question, options }) }),
  votePoll: (pollId: string, optionIndex: number) =>
    fetchApi(`/messages/poll/vote/${pollId}`, { method: "PUT", body: JSON.stringify({ optionIndex }) }),
  getPolls: (chatId: string) =>
    fetchApi(`/messages/polls/${chatId}`),
  viewOnce: (messageId: string) =>
    fetchApi(`/messages/${messageId}/view-once`, { method: "PUT" }),
};

export const statusApi = {
  list: () => fetchApi("/statuses"),
  create: (data: FormData) =>
    fetchApi("/statuses", { method: "POST", body: data }),
  view: (id: string) =>
    fetchApi(`/statuses/${id}/view`, { method: "POST" }),
  views: (id: string) =>
    fetchApi(`/statuses/${id}/views`),
  remove: (id: string) =>
    fetchApi(`/statuses/${id}`, { method: "DELETE" }),
  like: (id: string) =>
    fetchApi(`/statuses/${id}/like`, { method: "POST" }),
};

export const aiApi = {
  chat: (messages: { role: string; content: string; images?: { mimeType: string; data: string }[] }[]) =>
    fetchApi("/ai/chat", { method: "POST", body: JSON.stringify({ messages }) }),
};

export const callsApi = {
  list: () => fetchApi("/calls"),
  clear: () => fetchApi("/calls", { method: "DELETE" }),
};

export const communityApi = {
  list: () => fetchApi("/communities"),
  get: (id: string) => fetchApi(`/communities/${id}`),
  create: (data: FormData) =>
    fetchApi("/communities", { method: "POST", body: data }),
  update: (id: string, data: FormData) =>
    fetchApi(`/communities/${id}`, { method: "PUT", body: data }),
  delete: (id: string) =>
    fetchApi(`/communities/${id}`, { method: "DELETE" }),
  join: (id: string) =>
    fetchApi(`/communities/${id}/join`, { method: "POST" }),
  leave: (id: string) =>
    fetchApi(`/communities/${id}/leave`, { method: "POST" }),
  addMembers: (id: string, userIds: string[]) =>
    fetchApi(`/communities/${id}/members`, { method: "POST", body: JSON.stringify({ userIds }) }),
  removeMember: (communityId: string, userId: string) =>
    fetchApi(`/communities/${communityId}/members/${userId}`, { method: "DELETE" }),
  addGroup: (id: string, chatId: string) =>
    fetchApi(`/communities/${id}/groups`, { method: "POST", body: JSON.stringify({ chatId }) }),
  removeGroup: (id: string, chatId: string) =>
    fetchApi(`/communities/${id}/groups/${chatId}`, { method: "DELETE" }),
  grantAnnouncement: (id: string, userId: string) =>
    fetchApi(`/communities/${id}/announcement/${userId}/grant`, { method: "POST" }),
  revokeAnnouncement: (id: string, userId: string) =>
    fetchApi(`/communities/${id}/announcement/${userId}/revoke`, { method: "POST" }),
};

export const groupStatusApi = {
  list: (chatId: string) => fetchApi(`/group-statuses/chat/${chatId}`),
  create: (chatId: string, data: { text?: string; mediaUrl?: string; mediaType?: string }) =>
    fetchApi(`/group-statuses/chat/${chatId}`, { method: "POST", body: JSON.stringify(data) }),
  remove: (id: string) => fetchApi(`/group-statuses/${id}`, { method: "DELETE" }),
  getPermissions: (chatId: string) => fetchApi(`/group-statuses/permissions/${chatId}`),
  grantPermission: (chatId: string, userId: string) =>
    fetchApi(`/group-statuses/permissions/${chatId}`, { method: "POST", body: JSON.stringify({ userId }) }),
  revokePermission: (chatId: string, userId: string) =>
    fetchApi(`/group-statuses/permissions/${chatId}/${userId}`, { method: "DELETE" }),
};

export const channelApi = {
  list: (search?: string) => fetchApi(`/channels${search ? `?search=${encodeURIComponent(search)}` : ""}`),
  my: () => fetchApi("/channels/my"),
  myPersonal: () => fetchApi("/channels/my-personal"),
  userPersonal: (userId: string) => fetchApi(`/channels/user/${userId}/personal`),
  get: (id: string) => fetchApi(`/channels/${id}`),
  create: (data: FormData) =>
    fetchApi("/channels", { method: "POST", body: data }),
  update: (id: string, data: FormData) =>
    fetchApi(`/channels/${id}`, { method: "PUT", body: data }),
  delete: (id: string) =>
    fetchApi(`/channels/${id}`, { method: "DELETE" }),
  follow: (id: string) =>
    fetchApi(`/channels/${id}/follow`, { method: "POST" }),
  unfollow: (id: string) =>
    fetchApi(`/channels/${id}/unfollow`, { method: "POST" }),
  postMessage: (channelId: string, data: FormData | { text: string }) =>
    fetchApi(`/channels/${channelId}/messages`, {
      method: "POST",
      body: data instanceof FormData ? data : JSON.stringify(data),
      ...(data instanceof FormData ? {} : { headers: { "Content-Type": "application/json" } }),
    }),
  getMessages: (channelId: string) =>
    fetchApi(`/channels/${channelId}/messages`),
  react: (channelId: string, messageId: string, emoji: string) =>
    fetchApi(`/channels/${channelId}/messages/${messageId}/react`, {
      method: "PUT",
      body: JSON.stringify({ emoji }),
    }),
  deleteMessage: (channelId: string, messageId: string) =>
    fetchApi(`/channels/${channelId}/messages/${messageId}`, { method: "DELETE" }),
};

export const paymentsApi = {
  list: () => fetchApi("/payments"),
  balance: () => fetchApi("/payments/balance"),
  deposit: (amount: number) =>
    fetchApi("/payments/deposit", { method: "POST", body: JSON.stringify({ amount }) }),
  send: (data: { toUserId: string; amount: number; currency?: string; note?: string; chatId?: string }) =>
    fetchApi("/payments", { method: "POST", body: JSON.stringify(data) }),
  get: (id: string) => fetchApi(`/payments/${id}`),
  refund: (id: string) => fetchApi(`/payments/${id}/refund`, { method: "POST" }),
};

async function fetchAdmin(path: string, options: RequestInit = {}) {
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (options.body instanceof FormData) delete headers["Content-Type"];
  // API_BASE already resolves per-platform (Capacitor → Vercel proxy).
  const baseUrl = API_BASE || (isCapacitorRuntime() ? VERCEL_API : isTauriRuntime() ? RENDER_API : "");
  const res = await fetch(`${baseUrl}/api/admin${path}`, { ...options, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Request failed" }));
    throw new Error(err.error || "Request failed");
  }
  return res.json();
}

export const broadcastApi = {
  list: () => fetchApi("/chats/broadcast"),
  create: (data: { name: string; memberIds: string[] }) =>
    fetchApi("/chats/broadcast", { method: "POST", body: JSON.stringify(data) }),
  send: (id: string, text: string) =>
    fetchApi(`/chats/broadcast/${id}/send`, { method: "POST", body: JSON.stringify({ text }) }),
  remove: (id: string) =>
    fetchApi(`/chats/broadcast/${id}`, { method: "DELETE" }),
};

export const adminApi = {
  verify: (secret: string) => fetchAdmin("/verify", { method: "POST", headers: { "X-Admin-Secret": secret } }),
  stats: () => fetchAdmin("/stats"),
  users: (q?: string) => fetchAdmin(`/users${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  getUser: (id: string) => fetchAdmin(`/users/${id}`),
  banUser: (id: string, ban: boolean, reason?: string) =>
    fetchAdmin(`/users/${id}/ban`, { method: "PUT", body: JSON.stringify({ ban, reason }) }),
  verifyUser: (id: string, verified: boolean) =>
    fetchAdmin(`/users/${id}/verify`, { method: "PUT", body: JSON.stringify({ verified }) }),
  setAdmin: (id: string, isAdmin: boolean) =>
    fetchAdmin(`/users/${id}/admin`, { method: "PUT", body: JSON.stringify({ isAdmin }) }),
  deleteUser: (id: string) => fetchAdmin(`/users/${id}`, { method: "DELETE" }),
  messages: (q?: string, chatId?: string) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (chatId) params.set("chatId", chatId);
    const qs = params.toString();
    return fetchAdmin(`/messages${qs ? `?${qs}` : ""}`);
  },
  chatMessages: (chatId: string) => fetchAdmin(`/messages/${chatId}`),
  chats: () => fetchAdmin("/chats"),
  activity: () => fetchAdmin("/activity"),
  feedback: () => fetchAdmin("/feedback"),
  businesses: (q?: string) => fetchAdmin(`/businesses${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  commerce: () => fetchAdmin("/commerce"),
  healthSummary: () => fetchAdmin("/health-summary"),
};

export const featuresApi = {
  getTemporalZone: (chatId: string) => fetchApi(`/features/temporal-zone/${chatId}`),
  setTemporalZone: (chatId: string, temporalZone: string) => fetchApi(`/features/temporal-zone/${chatId}`, { method: "PUT", body: JSON.stringify({ temporalZone }) }),
  createReminder: (messageId: string, hours: number) => fetchApi("/features/reminders", { method: "POST", body: JSON.stringify({ messageId, hours }) }),
  getReminders: () => fetchApi("/features/reminders"),
  dismissReminder: (id: string) => fetchApi(`/features/reminders/${id}/dismiss`, { method: "POST" }),
  eyeball: (messageId: string) => fetchApi("/features/eyeballs", { method: "POST", body: JSON.stringify({ messageId }) }),
  getUnreadEyeballs: () => fetchApi("/features/eyeballs/unread"),
  markEyeballRead: (id: string) => fetchApi(`/features/eyeballs/${id}/read`, { method: "POST" }),
  getEyeballDigest: () => fetchApi("/features/eyeballs/digest"),
  setAnchor: (messageId: string, lat: number, lng: number, radius: number, label: string) => fetchApi("/features/anchor", { method: "POST", body: JSON.stringify({ messageId, lat, lng, radius, label }) }),
  getNearby: (chatId: string, lat: number, lng: number) => fetchApi(`/features/nearby/${chatId}?lat=${lat}&lng=${lng}`),
  setPresence: (mode: string) => fetchApi("/features/presence", { method: "PUT", body: JSON.stringify({ mode }) }),
  getPresence: (userId: string) => fetchApi(`/features/presence/${userId}`),
  createBranch: (chatId: string, parentMessageId: string, title?: string) => fetchApi("/features/branches", { method: "POST", body: JSON.stringify({ chatId, parentMessageId, title }) }),
  getBranches: (chatId: string) => fetchApi(`/features/branches/${chatId}`),
  addBranchMessage: (branchId: string, text: string) => fetchApi(`/features/branches/${branchId}/messages`, { method: "POST", body: JSON.stringify({ text }) }),
  mergeBranch: (branchId: string) => fetchApi(`/features/branches/${branchId}/merge`, { method: "POST" }),
  deleteBranch: (branchId: string) => fetchApi(`/features/branches/${branchId}`, { method: "DELETE" }),
  toneShift: (text: string, tone: string) => fetchApi("/features/tone-shift", { method: "POST", body: JSON.stringify({ text, tone }) }),
  sendNudge: (recipientId: string, chatId: string) => fetchApi("/features/nudge", { method: "POST", body: JSON.stringify({ recipientId, chatId }) }),
  getNudgeTokens: () => fetchApi("/features/nudge-tokens"),
};

export const aiSmartApi = {
  analyze: (message: string, context?: string) => fetchApi("/ai/analyze", { method: "POST", body: JSON.stringify({ message, context }) }),
  translate: (message: string, targetLanguage: string) => fetchApi("/ai/translate", { method: "POST", body: JSON.stringify({ message, targetLanguage }) }),
  suggest: (messages: { senderName: string; text: string }[]) => fetchApi("/ai/suggest", { method: "POST", body: JSON.stringify({ messages }) }),
};

export const ghostApi = {
  create: (name?: string, expiryMinutes?: number) => fetchApi("/ghost/create", { method: "POST", body: JSON.stringify({ name, expiryMinutes }) }),
  join: (roomId: string, ghostCode: string) => fetchApi("/ghost/join", { method: "POST", body: JSON.stringify({ roomId, ghostCode }) }),
  messages: (roomId: string) => fetchApi(`/ghost/${roomId}/messages`),
  send: (roomId: string, text: string) => fetchApi(`/ghost/${roomId}/send`, { method: "POST", body: JSON.stringify({ text }) }),
  reveal: (roomId: string) => fetchApi(`/ghost/${roomId}/reveal`, { method: "POST" }),
  // DarkWeb - alias-masked chambers with expiring messages
  darkCreate: (name?: string, expiryMinutes?: number) => fetchApi("/ghost/dark/create", { method: "POST", body: JSON.stringify({ name, expiryMinutes }) }),
  darkJoin: (roomId: string, ghostCode: string) => fetchApi("/ghost/dark/join", { method: "POST", body: JSON.stringify({ roomId, ghostCode }) }),
  darkMessages: (roomId: string) => fetchApi(`/ghost/dark/${roomId}/messages`),
  darkSend: (roomId: string, data: { ciphertext: string; alias: string; ephemeralId: string }) => fetchApi(`/ghost/dark/${roomId}/send`, { method: "POST", body: JSON.stringify(data) }),
  darkPurge: (roomId: string) => fetchApi(`/ghost/dark/${roomId}/purge`, { method: "DELETE" }),
};

export const honeypotApi = {
  start: (difficulty: string) => fetchApi("/honeypot/start", { method: "POST", body: JSON.stringify({ difficulty }) }),
  flag: (honeypotId: string, vulnerabilityId: string, payload: string) => fetchApi("/honeypot/flag", { method: "POST", body: JSON.stringify({ honeypotId, vulnerabilityId, payload }) }),
  leaderboard: () => fetchApi("/honeypot/leaderboard"),
};

export const integrityApi = {
  seal: (payload: { message?: string; messageId?: string; chatId?: string }) => fetchApi("/integrity/timestamp", { method: "POST", body: JSON.stringify(payload) }),
  verify: (hash: string) => fetchApi(`/integrity/verify/${hash}`),
  chain: () => fetchApi("/integrity/chain"),
};

export const ephemeralApi = {
  start: (chatId: string, durationMinutes?: number) => fetchApi(`/ephemeral/${chatId}/start`, { method: "POST", body: JSON.stringify({ durationMinutes }) }),
  status: (chatId: string) => fetchApi(`/ephemeral/${chatId}/status`),
  messages: (chatId: string) => fetchApi(`/ephemeral/${chatId}/messages`),
  send: (chatId: string, data: { ciphertext: string; alias: string; mediaCiphertext?: string; mediaType?: string }) => fetchApi(`/ephemeral/${chatId}/send`, { method: "POST", body: JSON.stringify(data) }),
  close: (chatId: string) => fetchApi(`/ephemeral/${chatId}/close`, { method: "POST" }),
};

export const localeApi = {
  detect: () => fetchApi("/locale/detect"),
};

export const insightsApi = {
  me: () => fetchApi("/insights/me"),
  setDnd: (minutes: number) => fetchApi("/insights/dnd", { method: "PUT", body: JSON.stringify({ minutes }) }),
};

export const gamificationApi = {
  me: () => fetchApi("/gamification/me"),
  checkIn: () => fetchApi("/gamification/check-in", { method: "POST" }),
  leaderboard: () => fetchApi("/gamification/leaderboard"),
};

export const chatExtrasApi = {
  archive: (chatId: string, archived: boolean) => fetchApi(`/chats/${chatId}/archive`, { method: "PUT", body: JSON.stringify({ archived }) }),
  setNickname: (userId: string, name: string | null) => {
    let existing: Record<string, string> = {};
    try { const u = JSON.parse(localStorage.getItem("flopram_user") || "null"); if (u?.nicknames) existing = typeof u.nicknames === "string" ? JSON.parse(u.nicknames) : u.nicknames; } catch {}
    if (name === null || name === "") delete existing[userId]; else existing[userId] = name;
    return authApi.updateProfile({ nicknames: JSON.stringify(existing) } as any);
  },
};

export const e2eeApi = {
  getBundle: () => fetchApi("/e2ee/keys/bundle"),
  getRemoteBundle: (userId: string) => fetchApi(`/e2ee/keys/bundle/${userId}`),
  publishPrekeys: (prekeys: any[]) => fetchApi("/e2ee/keys/prekeys", { method: "POST", body: JSON.stringify({ prekeys }) }),
  getPrekeys: () => fetchApi("/e2ee/keys/prekeys"),
  rotateSignedPrekey: () => fetchApi("/e2ee/keys/signed-prekey", { method: "POST" }),
  sharedSecret: (remoteUserId: string) => fetchApi(`/e2ee/shared-secret/${remoteUserId}`, { method: "POST" }),
  encrypt: (remoteUserId: string, plaintext: string) => fetchApi("/e2ee/encrypt", { method: "POST", body: JSON.stringify({ remoteUserId, plaintext }) }),
  decrypt: (remoteUserId: string, ciphertext: string, iv: string, keyId: number) => fetchApi("/e2ee/decrypt", { method: "POST", body: JSON.stringify({ remoteUserId, ciphertext, iv, keyId }) }),
  getSession: (remoteUserId: string) => fetchApi(`/e2ee/sessions/${remoteUserId}`),
  saveSession: (remoteUserId: string, data: any) => fetchApi(`/e2ee/sessions/${remoteUserId}`, { method: "PUT", body: JSON.stringify(data) }),
  deleteSession: (remoteUserId: string) => fetchApi(`/e2ee/sessions/${remoteUserId}`, { method: "DELETE" }),
  getSenderKey: (groupId: string) => fetchApi(`/e2ee/sender-keys/${groupId}`),
  setSenderKey: (groupId: string, senderKey: string) => fetchApi("/e2ee/sender-keys", { method: "POST", body: JSON.stringify({ groupId, senderKey }) }),
};

export const launchApi = {
  getFolders: () => fetchApi("/launch/folders"),
  createFolder: (name: string, emoji?: string, chatIds?: string[]) => fetchApi("/launch/folders", { method: "POST", body: JSON.stringify({ name, emoji, chatIds }) }),
  updateFolder: (id: string, name: string, emoji?: string, chatIds?: string[]) => fetchApi(`/launch/folders/${id}`, { method: "PUT", body: JSON.stringify({ name, emoji, chatIds }) }),
  deleteFolder: (id: string) => fetchApi(`/launch/folders/${id}`, { method: "DELETE" }),
  getSaved: () => fetchApi("/launch/saved"),
  toggleSaved: (messageId: string) => fetchApi("/launch/saved", { method: "POST", body: JSON.stringify({ messageId }) }),
  deleteSaved: (messageId: string) => fetchApi(`/launch/saved/${messageId}`, { method: "DELETE" }),
  getScheduled: (chatId: string) => fetchApi(`/messages/scheduled/${chatId}`),
  scheduleMessage: (chatId: string, text: string, scheduleAt: string) => fetchApi("/messages/schedule", { method: "POST", body: JSON.stringify({ chatId, text, scheduleAt }) }),
  deleteScheduled: (id: string) => fetchApi(`/messages/schedule/${id}`, { method: "DELETE" }),
  updateInvite: (chatId: string, expiresInHours?: number, maxUses?: number, joinApproval?: boolean) => fetchApi(`/launch/invite/${chatId}`, { method: "PUT", body: JSON.stringify({ expiresInHours, maxUses, joinApproval }) }),
  getJoinRequests: (chatId: string) => fetchApi(`/launch/join-requests/${chatId}`),
  approveJoinRequest: (id: string, status: string) => fetchApi(`/launch/join-requests/${id}`, { method: "PUT", body: JSON.stringify({ status }) }),
  getStickerPacks: () => fetchApi("/launch/sticker-packs"),
  createStickerPack: (name: string, stickers: any[]) => fetchApi("/launch/sticker-packs", { method: "POST", body: JSON.stringify({ name, stickers }) }),
  getSubscription: () => fetchApi("/launch/subscription"),
  setSubscription: (tier: string) => fetchApi("/launch/subscription", { method: "POST", body: JSON.stringify({ tier }) }),
  getStorage: () => fetchApi("/launch/storage"),
  getAnalytics: () => fetchApi("/launch/analytics"),
  getApiTokens: () => fetchApi("/launch/api-tokens"),
  createApiToken: (name: string) => fetchApi("/launch/api-tokens", { method: "POST", body: JSON.stringify({ name }) }),
  deleteApiToken: (id: string) => fetchApi(`/launch/api-tokens/${id}`, { method: "DELETE" }),
  getBusinessProfile: () => fetchApi("/launch/business-profile"),
  setBusinessProfile: (data: any) => fetchApi("/launch/business-profile", { method: "PUT", body: JSON.stringify(data) }),
  searchBusinesses: (q?: string, category?: string, limit?: number) => {
    const params = new URLSearchParams();
    if (q?.trim()) params.set("q", q.trim());
    if (category?.trim()) params.set("category", category.trim());
    if (limit) params.set("limit", String(limit));
    return fetchApi(`/launch/businesses?${params.toString()}`);
  },
  getBusinessCategories: () => fetchApi("/launch/businesses/categories"),
  getBusiness: (userId: string) => fetchApi(`/launch/businesses/${userId}`),
  getCatalog: (userId: string) => fetchApi(`/catalog/${userId}`),
  getCatalogItem: (userId: string, itemId: string) => fetchApi(`/catalog/${userId}/items/${itemId}`),
  listCatalogCategories: () => fetchApi("/catalog/manage/categories"),
  createCatalogCategory: (data: { name: string; description?: string }) =>
    fetchApi("/catalog/manage/categories", { method: "POST", body: JSON.stringify(data) }),
  updateCatalogCategory: (id: string, data: { name: string; description?: string | null }) =>
    fetchApi(`/catalog/manage/categories/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteCatalogCategory: (id: string) =>
    fetchApi(`/catalog/manage/categories/${id}`, { method: "DELETE" }),
  listCatalogItems: () => fetchApi("/catalog/manage/items"),
  createCatalogItem: (data: object) =>
    fetchApi("/catalog/manage/items", { method: "POST", body: JSON.stringify(data) }),
  updateCatalogItem: (id: string, data: object) =>
    fetchApi(`/catalog/manage/items/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteCatalogItem: (id: string) =>
    fetchApi(`/catalog/manage/items/${id}`, { method: "DELETE" }),
  uploadCatalogItemImage: (id: string, file: File) => {
    const form = new FormData();
    form.append("image", file);
    return fetchApi(`/catalog/manage/items/${id}/image`, { method: "POST", body: form });
  },
  translate: (text: string, targetLang?: string) => fetchApi("/launch/translate", { method: "POST", body: JSON.stringify({ text, targetLang }) }),
  setSelfDestruct: (messageId: string, hours: number) => fetchApi(`/launch/messages/${messageId}/self-destruct`, { method: "PUT", body: JSON.stringify({ hours }) }),
  sendFeedback: (message: string) => fetchApi("/launch/feedback", { method: "POST", body: JSON.stringify({ message }) }),
  getInviteCode: () => fetchApi("/launch/invite-code"),
  redeemInvite: (code: string) => fetchApi(`/launch/redeem-invite/${code}`, { method: "POST" }),
};

/**
 * Cart (Stage 10). Server-authoritative: every mutation returns the full
 * cart DTO, so UI applies responses directly instead of merging state.
 * Only catalogItemId + quantity are ever sent; price/ownership resolve
 * server-side.
 */
export const cartApi = {
  get: () => fetchApi("/cart"),
  add: (catalogItemId: string, quantity: number = 1) =>
    fetchApi("/cart/items", { method: "POST", body: JSON.stringify({ catalogItemId, quantity }) }),
  update: (lineId: string, quantity: number) =>
    fetchApi(`/cart/items/${lineId}`, { method: "PATCH", body: JSON.stringify({ quantity }) }),
  remove: (lineId: string) =>
    fetchApi(`/cart/items/${lineId}`, { method: "DELETE" }),
  clear: () => fetchApi("/cart", { method: "DELETE" }),
};

/**
 * Orders (Stage 11). Creation takes an optional customer note and an
 * optional idempotency key only — prices, totals and ownership resolve
 * server-side. No payment fields exist at this stage.
 */
export const orderApi = {
  create: (note?: string | null, idempotencyKey?: string | null) =>
    fetchApi("/orders", {
      method: "POST",
      body: JSON.stringify({ note: note ?? null }),
      ...(idempotencyKey ? { headers: { "X-Idempotency-Key": idempotencyKey } } : {}),
    }),
  list: () => fetchApi("/orders"),
  get: (id: string) => fetchApi(`/orders/${id}`),
  cancel: (id: string) => fetchApi(`/orders/${id}/cancel`, { method: "POST" }),
};

export const businessOrderApi = {
  list: () => fetchApi("/orders/business/orders"),
  get: (id: string) => fetchApi(`/orders/business/orders/${id}`),
  setStatus: (id: string, status: string) =>
    fetchApi(`/orders/business/orders/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }),
};

/**
 * Order payments (Stage 12). The server derives every amount from the
 * authoritative Order; the client sends no money values — only an
 * idempotency key header for safe retries.
 */
export const orderPaymentApi = {
  create: (orderId: string, idempotencyKey: string) =>
    fetchApi(`/orders/${orderId}/payment`, {
      method: "POST",
      body: JSON.stringify({}),
      headers: { "X-Idempotency-Key": idempotencyKey },
    }),
  get: (orderId: string) => fetchApi(`/orders/${orderId}/payment`),
  verify: (orderId: string, attemptId: string) =>
    fetchApi(`/orders/${orderId}/payment/${attemptId}/verify`, { method: "POST" }),
};

/**
 * Bookings (Stage 13). The server derives service, duration, timezone,
 * availability, conflicts, timestamps, reference and status — the client
 * only requests a desired start time (UTC ISO) plus an idempotency key.
 * Times returned are UTC ISO with a display timezone; the client never
 * declares availability.
 */
export const bookingApi = {
  create: (catalogItemId: string, startAt: string, note: string | null, idempotencyKey?: string) =>
    fetchApi("/bookings", {
      method: "POST",
      body: JSON.stringify({ catalogItemId, startAt, note }),
      ...(idempotencyKey ? { headers: { "X-Idempotency-Key": idempotencyKey } } : {}),
    }),
  list: () => fetchApi("/bookings"),
  get: (id: string) => fetchApi(`/bookings/${id}`),
  cancel: (id: string, reason?: string) =>
    fetchApi(`/bookings/${id}/cancel`, {
      method: "POST",
      body: JSON.stringify(reason ? { reason } : {}),
    }),
  availability: (businessId: string, catalogItemId: string, date: string) =>
    fetchApi(
      `/bookings/availability?businessId=${encodeURIComponent(businessId)}&catalogItemId=${encodeURIComponent(catalogItemId)}&date=${encodeURIComponent(date)}`
    ),
};

export const businessBookingApi = {
  list: () => fetchApi("/bookings/business/bookings"),
  get: (id: string) => fetchApi(`/bookings/business/bookings/${id}`),
  setStatus: (id: string, status: string, businessNote?: string, cancelReason?: string) =>
    fetchApi(`/bookings/business/bookings/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status, businessNote, cancelReason }),
    }),
  getHours: () => fetchApi("/bookings/business/hours"),
  saveHours: (hours: { dayOfWeek: number; openMinutes: number; closeMinutes: number; isClosed: boolean }[]) =>
    fetchApi("/bookings/business/hours", { method: "PUT", body: JSON.stringify({ hours }) }),
};

/**
 * Operations hub (Stage 14). Strictly read-only projections — one
 * bounded fetch replaces the orders+bookings list fetches on hub
 * surfaces. Mutations still go through the domain endpoints above.
 */
export const activityApi = {
  get: () => fetchApi("/activity"),
  business: () => fetchApi("/activity/business"),
};

/**
 * Transaction notifications (Stage 18). Read-only list plus a single
 * mark-read mutation scoped to the caller's own rows. Realtime
 * (tx-event socket) is additive: this GET is always the authority and
 * the recovery path after reconnects.
 */
export const notificationsApi = {
  list: (limit?: number) =>
    fetchApi(`/notifications${typeof limit === "number" ? `?limit=${Math.max(1, Math.min(50, Math.floor(limit)))}` : ""}`),
  unreadCount: () => fetchApi("/notifications/unread-count"),
  markRead: (id: string) => fetchApi(`/notifications/${encodeURIComponent(id)}/read`, { method: "PATCH" }),
};

/** Business operations: owner-scoped inventory and CRM records. */
export const businessOperationsApi = {
  inventory: () => fetchApi("/business-operations/inventory"),
  updateInventory: (itemId: string, data: {
    trackInventory?: boolean; stockQuantity?: number; lowStockThreshold?: number;
    sku?: string | null; adjustment?: number; reason?: string; note?: string;
  }) => fetchApi(`/business-operations/inventory/${encodeURIComponent(itemId)}`, {
    method: "PATCH", body: JSON.stringify(data),
  }),
  inventoryMovements: (itemId: string) =>
    fetchApi(`/business-operations/inventory/${encodeURIComponent(itemId)}/movements`),
  customers: () => fetchApi("/business-operations/customers"),
  updateCustomer: (customerId: string, data: { notes?: string; tags?: string[]; lastContactAt?: string | null }) =>
    fetchApi(`/business-operations/customers/${encodeURIComponent(customerId)}`, {
      method: "PUT", body: JSON.stringify(data),
    }),
};
