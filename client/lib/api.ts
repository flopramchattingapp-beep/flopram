import { dedupedFetch, setCache, invalidate } from "./cache";

const RENDER_API = "https://flopram.onrender.com";

/** Timed fetch that throws a TimeoutError instead of hanging forever. */
async function fetchWithTimeout(url: string, ms: number, init?: RequestInit): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(new Error("TimeoutError")), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

export interface ConnectionDiagnosis {
  /** Raw internet works (Google 204 reachable). */
  internet: boolean;
  /** flopram.onrender.com reachable at TCP/TLS level (CORS-opaque check). */
  serverReachable: boolean;
  /** Full API path works with CORS (parsed health JSON). */
  apiOk: boolean;
  apiMs: number | null;
}

/**
 * Differential diagnosis for "can't reach the server" failures.
 * Runs three parallel timed probes so the error message can say whether
 * it's the device connection, the route to Render, or a waking server —
 * instead of a generic "check your internet".
 */
export async function diagnoseConnection(): Promise<ConnectionDiagnosis> {
  const out: ConnectionDiagnosis = { internet: false, serverReachable: false, apiOk: false, apiMs: null };
  const apiBase = (typeof window !== "undefined" &&
    (window as any).Capacitor?.isNativePlatform?.())
    ? RENDER_API
    : "";
  const jobs: Promise<void>[] = [
    (async () => {
      try {
        await fetchWithTimeout("https://www.google.com/generate_204", 6000, { mode: "no-cors" });
        out.internet = true;
      } catch {}
    })(),
    (async () => {
      try {
        // no-cors: resolves opaque on ANY http response, rejects only on
        // DNS/TCP/TLS failure — exactly what we want to isolate.
        await fetchWithTimeout(`${RENDER_API}/api/health`, 7000, { mode: "no-cors" });
        out.serverReachable = true;
      } catch {}
    })(),
    (async () => {
      try {
        const t0 = Date.now();
        const r = await fetchWithTimeout(`${apiBase}/api/health`, 8000);
        const j = await r.json().catch(() => null);
        if (r.ok && j?.status === "ok") {
          out.apiOk = true;
          out.apiMs = Date.now() - t0;
        }
      } catch {}
    })(),
  ];
  await Promise.all(jobs);
  return out;
}

/** Precise sign-in/register failure message after running the diagnosis. */
export async function friendlyAuthErrorAsync(err: any): Promise<string> {
  const basic = friendlyAuthError(err);
  // Server-sent errors (wrong password etc.) need no diagnosis.
  if (err instanceof TypeError === false && !/failed to fetch|networkerror|network request failed|unable to resolve host|no address associated|timeout|timed out|abort|load failed/i.test(String(err?.message || ""))) {
    return basic;
  }
  try {
    const d = await diagnoseConnection();
    if (!d.internet) return "No internet connection. Turn off airplane mode / check Wi-Fi or mobile data, then try again.";
    if (!d.serverReachable) {
      return "Internet works, but flopram.onrender.com can't be reached from this device. Check Private DNS, VPN, or ad-blocker apps (or try another network) — the servers are online.";
    }
    if (!d.apiOk) return "The server is waking up (free hosting sleeps when idle). Wait about 30 seconds and tap again.";
  } catch {}
  return basic;
}

/** Turn low-level fetch failures into actionable sign-in/register messages. */
export function friendlyAuthError(err: any, fallback = "Something went wrong. Try again."): string {
  const msg = String(err?.message || "");
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return "You're offline. Check your connection and try again.";
  }
  if (
    err instanceof TypeError ||
    /failed to fetch|networkerror|network request failed|unable to resolve host|no address associated|timeout|timed out|abort/i.test(msg)
  ) {
    return "Can't reach Flopram servers. Check your connection and tap again.";
  }
  return msg || fallback;
}
function isNativeRuntime(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as any;
  return !!(w.Capacitor?.isNativePlatform?.() || w.__TAURI__);
}
const API_BASE = (() => {
  const env = process.env.NEXT_PUBLIC_API_URL || "";
  if (env) return env;
  if (isNativeRuntime()) return RENDER_API;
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

    // Native shell has no Vercel rewrite — ensure absolute URL
    const url = API_URL.startsWith("http") ? `${API_URL}${path}` : `${API_URL}${path}`;
    // Fallback for native where API_BASE was "" at module init but runtime is native
    const finalUrl =
      !API_BASE && isNativeRuntime() ? `${RENDER_API}/api${path}` : url;
    let res: Response;
    try {
      res = await fetch(finalUrl, { ...options, headers });
    } catch (err) {
      // Network-level failure (offline, waking radio, transient DNS):
      // retry idempotent GETs once after a short pause. Mutations are
      // never retried automatically (would risk duplicates).
      if (!isGet) throw err;
      await new Promise((r) => setTimeout(r, 1200));
      res = await fetch(finalUrl, { ...options, headers });
    }

    if (res.status === 401) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      window.location.href = "/login";
      throw new Error("Unauthorized");
    }

    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: "Request failed" }));
      throw new Error(err.error || "Request failed");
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

export const chatsApi = {
  list: () => fetchApi("/chats"),
  get: (id: string) => fetchApi(`/chats/${id}`),
  create: (data: { participantId?: string; participantIds?: string[]; isGroup?: boolean; name?: string }) =>
    fetchApi("/chats", { method: "POST", body: JSON.stringify(data) }),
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
  send: (chatId: string, data: FormData | { text: string; replyToId?: string; locationData?: string; contactData?: string }) =>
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
  const adminUrl = !API_BASE && isNativeRuntime() ? `${RENDER_API}/api/admin${path}` : `${API_URL}/admin${path}`;
  const res = await fetch(adminUrl, { ...options, headers });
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
  // DarkWeb - completely anonymous, onion-routed, E2EE, no traces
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
  getBusinessProfile: () => fetchApi("/launch/business-profile"),
  setBusinessProfile: (data: any) => fetchApi("/launch/business-profile", { method: "PUT", body: JSON.stringify(data) }),
  translate: (text: string, targetLang?: string) => fetchApi("/launch/translate", { method: "POST", body: JSON.stringify({ text, targetLang }) }),
  setSelfDestruct: (messageId: string, hours: number) => fetchApi(`/launch/messages/${messageId}/self-destruct`, { method: "PUT", body: JSON.stringify({ hours }) }),
  sendFeedback: (message: string) => fetchApi("/launch/feedback", { method: "POST", body: JSON.stringify({ message }) }),
  getInviteCode: () => fetchApi("/launch/invite-code"),
  redeemInvite: (code: string) => fetchApi(`/launch/redeem-invite/${code}`, { method: "POST" }),
};
