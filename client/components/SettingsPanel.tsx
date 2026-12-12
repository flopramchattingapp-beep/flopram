"use client";

import { useState, useEffect, useRef } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useNotifications } from "@/hooks/useNotifications";
import {
  getNativeNotificationPermissionState,
  requestNativeNotificationPermission,
} from "@/hooks/useNativeNotify";
import {
  authApi,
  chatsApi,
  paymentsApi,
  messagesApi,
  launchApi,
  diagnosticsApi,
  getApiHost,
} from "@/lib/api";
import {
  getNotifPrefs,
  setNotifPref,
  playOutgoingPing,
  startRingtone,
  NotifPrefs,
} from "@/lib/notifPrefs";
import { languages, t } from "@/lib/i18n";
import {
  FlaskConical,
  Camera,
  User as UserIcon,
  Laptop,
  Shield,
  Palette,
  Globe,
  HelpCircle,
  UserPlus,
  Crown,
  Briefcase,
  CreditCard,
  Star,
  Settings,
  ChevronRight,
  ChevronLeft,
  Monitor,
  ScanLine,
  Bell,
  Database,
  Phone,
  Sparkles,
} from "lucide-react";
import ProfileCard from "./ProfileCard";
import { useTheme } from "./ThemeContext";
import { User } from "@/lib/types";
import SubscriptionPanel from "./SubscriptionPanel";
import QRScanner from "./QRScanner";
import packageJson from "../../package.json";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { getSocket } from "@/lib/socket";
import MobileAppUpdater from "./MobileAppUpdater";

/** Business-only custom brand color (free keeps the curated swatches). */
function BrandColorPicker({
  accentColor, setAccentColor, showMsg,
}: {
  accentColor: string;
  setAccentColor: (c: string) => void;
  showMsg: (m: string) => void;
}) {
  const [tier, setTier] = useState("free");
  const [hex, setHex] = useState(accentColor);
  useEffect(() => {
    import("@/lib/api").then(({ launchApi }) =>
      launchApi.getSubscription().then((s: any) => setTier(s?.effectiveTier || s?.tier || "free")).catch(() => {})
    );
  }, []);
  if (tier !== "business") {
    return (
      <p className="text-[11px] text-white/30 mb-3">
        Custom brand color is a Business feature — presets above are free for everyone.
      </p>
    );
  }
  const apply = () => {
    const v = hex.trim();
    if (!/^#[0-9a-fA-F]{6}$/.test(v)) {
      showMsg("Enter a 6-digit hex color like #1d4ed8");
      return;
    }
    setAccentColor(v);
    showMsg("Brand color updated");
  };
  return (
    <div className="flex items-center gap-2 mb-3">
      <input
        type="color"
        value={/^#[0-9a-fA-F]{6}$/.test(hex) ? hex : "#059669"}
        onChange={(e) => setHex(e.target.value)}
        className="w-10 h-10 rounded-full bg-transparent cursor-pointer flex-shrink-0"
        aria-label="Custom brand color"
      />
      <input
        value={hex}
        onChange={(e) => setHex(e.target.value)}
        placeholder="#1d4ed8"
        maxLength={7}
        spellCheck={false}
        className="flex-1 min-w-0 bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm font-mono focus:outline-none focus:border-green-500"
      />
      <button onClick={apply} className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-500">
        Apply
      </button>
    </div>
  );
}

function shellKind(): string {
  if (typeof window === "undefined") return "unknown";
  const w = window as any;
  if (w.Capacitor?.isNativePlatform?.()) return "Android/iOS app";
  if (w.__TAURI__) return "Desktop app";
  return "Web browser";
}

/** Self-test card: tells the user (and support) exactly what is reachable. */
function ConnectionDiagnostics() {
  const online = useOnlineStatus();
  const { token } = useAuth();
  const [apiMs, setApiMs] = useState<number | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [apiHost, setApiHost] = useState<string | null>(null);
  const [socketState, setSocketState] = useState<"checking" | "connected" | "failed">("checking");
  const [socketError, setSocketError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const socketRef = useRef<ReturnType<typeof getSocket> | null>(null);
  const socketTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const runCheck = async () => {
    setChecking(true);
    setApiError(null);
    setApiMs(null);
    setSocketError(null);
    const t0 = Date.now();
    try {
      await diagnosticsApi.health();
      setApiMs(Date.now() - t0);
      setApiHost(getApiHost());
    } catch (err: any) {
      const msg = String(err?.message || "");
      setApiError(
        /failed to fetch|networkerror|resolve host|no address|timeout|load failed/i.test(msg) || !online
          ? "Unreachable — no usable connection to Flopram servers"
          : msg || "Check failed"
      );
    } finally {
      setChecking(false);
    }

    const socket = socketRef.current;
    if (!socket) {
      setSocketState("failed");
      setSocketError(token ? "Realtime socket unavailable" : "Sign in to test realtime");
    } else if (socket.connected) {
      setSocketState("connected");
      setSocketError(null);
    } else {
      setSocketState("checking");
      socket.connect();
      if (socketTimer.current) clearTimeout(socketTimer.current);
      socketTimer.current = setTimeout(() => {
        if (!socket.connected) {
          setSocketState("failed");
          setSocketError("No realtime response yet");
        }
      }, 10000);
    }
  };

  useEffect(() => {
    if (!token) {
      setSocketState("failed");
      setSocketError("Sign in to test realtime");
      void runCheck();
      return;
    }

    const socket = getSocket(token);
    socketRef.current = socket;
    const onConnect = () => {
      setSocketState("connected");
      setSocketError(null);
      if (socketTimer.current) clearTimeout(socketTimer.current);
    };
    const onDisconnect = () => setSocketState("checking");
    const onConnectError = (error: Error) => {
      setSocketState("failed");
      setSocketError(
        error.message === "Authentication required"
          ? "Authentication rejected"
          : error.message || "Realtime connection failed"
      );
      if (socketTimer.current) clearTimeout(socketTimer.current);
    };
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onConnectError);
    setSocketState(socket.connected ? "connected" : "checking");
    runCheck();
    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onConnectError);
      if (socketTimer.current) clearTimeout(socketTimer.current);
      socketRef.current = null;
    };
    // The check intentionally runs once on mount; the button triggers retries.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const Dot = ({ ok }: { ok: boolean | null }) => (
    <span className={`w-2 h-2 rounded-full flex-shrink-0 ${ok == null ? "bg-gray-500" : ok ? "bg-emerald-500" : "bg-red-500"}`} />
  );

  return (
    <div className="px-4 py-3 border-b border-gray-800/50">
      <p className="text-white text-sm">Connection status</p>
      <p className="text-gray-500 text-xs mt-0.5 mb-2">
        If messaging fails, this shows whether it&apos;s your connection or the servers.
      </p>
      <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-3 space-y-2 text-xs font-mono">
        <div className="flex items-center gap-2 text-white/80">
          <Dot ok={true} /> <span>App v{packageJson.version} · {shellKind()}</span>
        </div>
        <div className="flex items-center gap-2 text-white/80">
          <Dot ok={online} /> <span>Device network: {online ? "online" : "OFFLINE"}</span>
        </div>
        <div className="flex items-center gap-2 text-white/80">
          <Dot ok={apiError ? false : apiMs != null ? true : null} />
          <span>
            Flopram servers:{" "}
            {apiMs != null
              ? `reachable (${apiMs} ms${apiHost ? ` via ${apiHost}` : ""})`
              : apiError || "checking…"}
          </span>
        </div>
        <div className="flex items-center gap-2 text-white/80">
          <Dot ok={socketState === "checking" ? null : socketState === "connected"} />
          <span>
            Realtime:{" "}
            {socketState === "connected"
              ? "connected"
              : socketState === "checking"
                ? "connecting…"
                : socketError || "unreachable"}
          </span>
        </div>
      </div>
      <div className="flex justify-end mt-2">
        <button
          onClick={runCheck}
          disabled={checking}
          className="px-4 py-1.5 rounded-full bg-white/[0.06] border border-white/10 text-white/70 text-xs hover:text-white disabled:opacity-50"
        >
          {checking ? "Testing…" : "Test again"}
        </button>
      </div>
    </div>
  );
}
import BusinessSetup from "./BusinessSetup";
import OrdersView from "./OrdersView";
import BookingsView from "./BookingsView";
import ActivityView from "./ActivityView";
import NotificationsView from "./NotificationsView";
import SettingsHeader from "./settings/SettingsHeader";
import Labs from "./Labs";

export type SettingsView =
  | "main"
  | "account"
  | "security"
  | "devices"
  | "privacy"
  | "notifications"
  | "storage"
  | "calls"
  | "ai"
  | "applock"
  | "advanced"
  | "blocked"
  | "payments"
  | "appearance"
  | "starred"
  | "orders"
  | "bookings"
  | "activity"
  | "notifications-list"
  | "subscription"
  | "business"
  | "help"
  | "language"
  | "invite"
  | "callsettings";

const VISIBILITY_OPTIONS = [
  { value: "everyone", label: "Everyone" },
  { value: "contacts", label: "My contacts" },
  { value: "nobody", label: "Nobody" },
];

const DISAPPEARING_OPTIONS = [
  { value: 0, label: "Off" },
  { value: 60, label: "1 minute" },
  { value: 300, label: "5 minutes" },
  { value: 900, label: "15 minutes" },
  { value: 3600, label: "1 hour" },
  { value: 86400, label: "24 hours" },
  { value: 604800, label: "7 days" },
  { value: 7776000, label: "90 days" },
];

const GROUPS_VISIBILITY_OPTIONS = [
  { value: "everyone", label: "Everyone" },
  { value: "contacts", label: "My contacts" },
  {
    value: "contacts_except",
    label:
      "My contacts, except admins who can't add you will have the option of inviting you instead",
  },
];

export default function SettingsPanel({
  initialView,
  txSignal,
  onOpenChat,
}: {
  initialView?: SettingsView;
  /** Open one transaction's existing detail (from a chat context card). */
  txSignal?: { view: "orders" | "bookings" | "activity"; id: string; nonce: number } | null;
  /** Open a DM (used for order follow-ups). Absent hides chat actions. */
  onOpenChat?: (
    u: { id: string; username: string; avatar: string | null },
    tx?: { kind: "order" | "booking"; id: string } | null
  ) => void;
}) {
  const { user, logout, updateUser } = useAuth();
  const { theme, setTheme, accentColor, setAccentColor } = useTheme();
  const [view, setView] = useState<SettingsView>("main");
  // Hub deep-links: ActivityView opens one order/booking inside the
  // existing detail views. Cleared on manual navigation so a later
  // visit starts at the list, not a stale detail.
  const [deepOrderId, setDeepOrderId] = useState<string | null>(null);
  const [deepBookingId, setDeepBookingId] = useState<string | null>(null);
  const goView = (v: SettingsView) => {
    setDeepOrderId(null);
    setDeepBookingId(null);
    setView(v);
  };
  // Deep-link support (e.g. Manage from your own public business
  // profile). Follows prop changes; manual navigation always wins after.
  useEffect(() => {
    if (initialView) setView(initialView);
  }, [initialView]);
  // Transaction detail signal (e.g. View order from a chat context
  // card). Opens the existing detail view with the item preselected.
  useEffect(() => {
    if (txSignal && (txSignal.view === "orders" || txSignal.view === "bookings")) {
      if (txSignal.view === "orders") {
        setDeepOrderId(txSignal.id);
        setDeepBookingId(null);
      } else {
        setDeepBookingId(txSignal.id);
        setDeepOrderId(null);
      }
      setView(txSignal.view);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [txSignal?.nonce]);
  const [editingPhone, setEditingPhone] = useState(false);
  const [securityNotifications, setSecurityNotifications] = useState(
    user?.securityNotifications !== false,
  );
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(
    user?.twoFactorEnabled || false,
  );
  const [pin, setPin] = useState("");
  const [recoveryEmail, setRecoveryEmail] = useState("");
  const [newNumber, setNewNumber] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [msg, setMsg] = useState("");
  const [readReceipts, setReadReceipts] = useState(
    user?.showReadReceipts !== false,
  );
  const [devices, setDevices] = useState<any[]>([]);
  const [selectedLang, setSelectedLang] = useState("en");
  const [feedbackText, setFeedbackText] = useState("");
  const [inviteCode, setInviteCode] = useState("loading...");

  const [lastSeenVis, setLastSeenVis] = useState(
    user?.lastSeenVisibility || "everyone",
  );
  const [profilePicVis, setProfilePicVis] = useState(
    user?.profilePicVisibility || "everyone",
  );
  const [aboutVis, setAboutVis] = useState(user?.aboutVisibility || "everyone");
  const [statusVis, setStatusVis] = useState(
    user?.statusVisibility || "everyone",
  );
  const [defaultDisappearing, setDefaultDisappearing] = useState(
    user?.defaultDisappearingDuration || 0,
  );
  const [groupsVis, setGroupsVis] = useState(
    user?.groupsVisibility || "everyone",
  );
  const [blockedUsers, setBlockedUsers] = useState<string[]>(() => {
    try {
      return JSON.parse(user?.blockedUsers || "[]");
    } catch {
      return [];
    }
  });
  const [blockedUsernames, setBlockedUsernames] = useState<
    { id: string; username: string }[]
  >([]);
  const [blockSearch, setBlockSearch] = useState("");
  const [allUsers, setAllUsers] = useState<{ id: string; username: string }[]>(
    [],
  );

  const [appLockPin, setAppLockPin] = useState("");
  const [appLockConfirm, setAppLockConfirm] = useState("");
  const [protectIp, setProtectIp] = useState(user?.protectIpInCalls || false);
  const [linkPreviewsOff, setLinkPreviewsOff] = useState(
    user?.linkPreviewsDisabled || false,
  );

  const [payments, setPayments] = useState<any[]>([]);
  const [paymentBalance, setPaymentBalance] = useState(0);
  const [sendToUserId, setSendToUserId] = useState("");
  const [sendAmount, setSendAmount] = useState("");
  const [sendNote, setSendNote] = useState("");
  const [depositAmount, setDepositAmount] = useState("");
  const [depositing, setDepositing] = useState(false);

  const [starredMessages, setStarredMessages] = useState<any[]>([]);
  const [loadingStarred, setLoadingStarred] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [labsView, setLabsView] = useState(false);
  const [settingsSearch, setSettingsSearch] = useState("");
  const [storageInfo, setStorageInfo] = useState<{ used: number; limit: number | null; tier: string } | null>(null);
  const [tierName, setTierName] = useState<string | null>(null);
  const [statusDraft, setStatusDraft] = useState<string>(
    (user as any)?.customStatus || "",
  );
  const [notifPrefs, setNotifPrefsState] = useState<NotifPrefs>(() =>
    getNotifPrefs(),
  );
  // Native shells: surface the OS-level notification permission so users
  // understand why nothing arrives (denied permission used to be silent).
  const [nativePerm, setNativePerm] = useState<"granted" | "denied" | "unsupported">(
    "unsupported",
  );
  useEffect(() => {
    getNativeNotificationPermissionState().then(setNativePerm);
  }, []);
  const handleNotifPref = <K extends keyof NotifPrefs>(
    key: K,
    value: NotifPrefs[K],
  ) => {
    setNotifPref(key, value);
    setNotifPrefsState(getNotifPrefs());
  };
  const {
    permission,
    supported,
    requestPermission,
    subscribeToPush,
    unsubscribeFromPush,
  } = useNotifications(user?.id);

  const showMsg = (text: string) => {
    setMsg(text);
    setTimeout(() => setMsg(""), 3000);
  };

  const loadPayments = async () => {
    try {
      const [list, bal] = await Promise.all([
        paymentsApi.list(),
        paymentsApi.balance(),
      ]);
      setPayments(list);
      setPaymentBalance(bal.balance || 0);
    } catch {}
  };

  const updateProfile = async (data: any) => {
    try {
      const updated = await authApi.updateProfile(data);
      const fullUser = { ...user, ...updated };
      localStorage.setItem("user", JSON.stringify(fullUser));
      if (updateUser) updateUser(fullUser as User);
      showMsg("Updated");
      return updated;
    } catch (err: any) {
      showMsg(err.message);
    }
  };

  const handleToggleTwoFactor = async () => {
    try {
      if (!twoFactorEnabled) {
        if (!pin || pin.length !== 6) {
          showMsg("PIN must be 6 digits");
          return;
        }
        await authApi.setTwoFactor({
          enabled: true,
          pin,
          recoveryEmail: recoveryEmail || undefined,
        });
        setTwoFactorEnabled(true);
        showMsg("Two-step verification enabled");
      } else {
        await authApi.setTwoFactor({ enabled: false });
        setTwoFactorEnabled(false);
        setPin("");
        showMsg("Two-step verification disabled");
      }
    } catch (err: any) {
      showMsg(err.message);
    }
  };

  const handleChangeNumber = async () => {
    if (!newNumber) return;
    try {
      const updated = await authApi.changeNumber(newNumber);
      const fullUser = { ...user, ...updated };
      localStorage.setItem("user", JSON.stringify(fullUser));
      if (updateUser) updateUser(fullUser as User);
      showMsg("Phone number updated");
      setEditingPhone(false);
      setNewNumber("");
    } catch (err: any) {
      showMsg(err.message);
    }
  };

  const handleRequestInfo = async () => {
    try {
      const info = await authApi.requestInfo();
      const blob = new Blob([JSON.stringify(info, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "flopram-account-info.json";
      a.click();
      URL.revokeObjectURL(url);
      showMsg("Account info downloaded");
    } catch (err: any) {
      showMsg(err.message);
    }
  };

  const handleDeleteAccount = async () => {
    try {
      await authApi.deleteAccount();
      logout();
    } catch (err: any) {
      showMsg(err.message);
    }
  };

  const handleToggleReadReceipts = async () => {
    const newVal = !readReceipts;
    setReadReceipts(newVal);
    await updateProfile({ showReadReceipts: newVal });
  };

  const handleVisibilityChange = async (field: string, value: string) => {
    const setters: Record<string, (v: string) => void> = {
      lastSeen: setLastSeenVis,
      profilePic: setProfilePicVis,
      about: setAboutVis,
      status: setStatusVis,
      groups: setGroupsVis,
    };
    const apiFields: Record<string, string> = {
      lastSeen: "lastSeenVisibility",
      profilePic: "profilePicVisibility",
      about: "aboutVisibility",
      status: "statusVisibility",
      groups: "groupsVisibility",
    };
    setters[field]?.(value);
    await updateProfile({ [apiFields[field]]: value });
  };

  const handleDisappearingChange = async (duration: number) => {
    setDefaultDisappearing(duration);
    await updateProfile({ defaultDisappearingDuration: duration });
  };

  const handleBlockUser = async (userId: string) => {
    const newBlocked = [...blockedUsers, userId];
    setBlockedUsers(newBlocked);
    await updateProfile({ blockedUsers: JSON.stringify(newBlocked) });
    showMsg("User blocked");
  };

  const handleUnblockUser = async (userId: string) => {
    const newBlocked = blockedUsers.filter((id) => id !== userId);
    setBlockedUsers(newBlocked);
    await updateProfile({ blockedUsers: JSON.stringify(newBlocked) });
    showMsg("User unblocked");
  };

  const handleToggleAppLock = async () => {
    if (user?.appLockEnabled) {
      await authApi.setAppLock(false);
      const updated = { ...user, appLockEnabled: false };
      localStorage.setItem("user", JSON.stringify(updated));
      if (updateUser) updateUser(updated as User);
      showMsg("App lock disabled");
    } else {
      if (!appLockPin || appLockPin.length !== 6) {
        showMsg("PIN must be 6 digits");
        return;
      }
      if (appLockPin !== appLockConfirm) {
        showMsg("PINs do not match");
        return;
      }
      await authApi.setAppLock(true, appLockPin);
      const updated = { ...user, appLockEnabled: true };
      localStorage.setItem("user", JSON.stringify(updated));
      if (updateUser) updateUser(updated as User);
      setAppLockPin("");
      setAppLockConfirm("");
      showMsg("App lock enabled");
    }
  };

  const handleToggleProtectIp = async () => {
    const newVal = !protectIp;
    setProtectIp(newVal);
    await updateProfile({ protectIpInCalls: newVal });
  };

  const handleToggleLinkPreviews = async () => {
    const newVal = !linkPreviewsOff;
    setLinkPreviewsOff(newVal);
    await updateProfile({ linkPreviewsDisabled: newVal });
  };

  const handleThemeChange = (t: "dark" | "light") => {
    setTheme(t);
    if (user) {
      updateProfile({ theme: t });
    }
  };

  const handleTogglePushAlerts = async () => {
    if (permission !== "granted") {
      const result = await requestPermission();
      if (result === "granted") {
        setPushEnabled(true);
        showMsg("Push alerts enabled");
      }
      return;
    }

    if (pushEnabled) {
      await unsubscribeFromPush();
      setPushEnabled(false);
      showMsg("Push alerts disabled");
    } else {
      const subscribed = await subscribeToPush();
      setPushEnabled(Boolean(subscribed));
      showMsg(
        subscribed ? "Push alerts enabled" : "Push alerts could not be enabled",
      );
    }
  };

  const handleLoadDevices = async () => {
    try {
      const data = await authApi.getDevices();
      setDevices(data);
    } catch {
      showMsg("Failed to load devices");
    }
  };

  const handleRevokeDevice = async (id: string) => {
    try {
      await authApi.revokeDevice(id);
      setDevices((prev) => prev.filter((d) => d.id !== id));
      showMsg("Device removed");
    } catch (err: any) {
      showMsg(err.message);
    }
  };

  const [linkCode, setLinkCode] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);
  const [showScanner, setShowScanner] = useState(false);

  const handleApproveDevice = async (codeOverride?: string) => {
    const code = (codeOverride ?? linkCode).trim();
    if (code.replace(/[^A-Za-z2-9]/g, "").length !== 8) {
      showMsg("Enter the 8-character code from the new device");
      return;
    }
    setLinkBusy(true);
    try {
      const res: any = await authApi.pairApprove(code);
      setLinkCode("");
      showMsg(`Linked ${res?.device?.name || "device"} — it can now sign itself in`);
      handleLoadDevices();
    } catch (err: any) {
      showMsg(err.message);
    } finally {
      setLinkBusy(false);
    }
  };

  // Camera scan of the companion's QR: {"v":1,"app":"flopram",...,"code":"XXXX-XXXX"}.
  // Approves immediately like WhatsApp; falls back to a bare 8-char code.
  const handleScanDecode = (text: string) => {
    setShowScanner(false);
    let code = "";
    try {
      const payload = JSON.parse(text);
      if (payload && payload.app === "flopram" && typeof payload.code === "string") {
        code = payload.code;
      }
    } catch {
      if (/^[A-Za-z2-9]{4}-?[A-Za-z2-9]{4}$/.test(text.trim())) code = text.trim();
    }
    if (!code) {
      showMsg("That QR code is not a Flopram link code");
      return;
    }
    setLinkCode(code.toUpperCase());
    handleApproveDevice(code);
  };

  const handleDenyDevice = async () => {
    const code = linkCode.trim();
    if (code.replace(/[^A-Za-z2-9]/g, "").length !== 8) {
      showMsg("Enter the 8-character code from the new device");
      return;
    }
    setLinkBusy(true);
    try {
      await authApi.pairDeny(code);
      setLinkCode("");
      showMsg("Link request declined");
    } catch (err: any) {
      showMsg(err.message);
    } finally {
      setLinkBusy(false);
    }
  };

  const loadStarredMessages = async () => {
    if (!user?.id) return;
    setLoadingStarred(true);
    try {
      const data = await messagesApi.starred(user.id);
      setStarredMessages(data);
    } catch {}
    setLoadingStarred(false);
  };

  const handleUnstar = async (messageId: string) => {
    try {
      await messagesApi.star(messageId);
      setStarredMessages((prev) => prev.filter((m: any) => m.id !== messageId));
      showMsg("Message unstarred");
    } catch (err: any) {
      showMsg(err.message);
    }
  };

  useEffect(() => {
    if (permission === "granted") {
      subscribeToPush()
        .then((sub) => setPushEnabled(Boolean(sub)))
        .catch(() => setPushEnabled(false));
    } else {
      setPushEnabled(false);
    }
  }, [permission, subscribeToPush]);

  useEffect(() => {
    if (view === "blocked" && allUsers.length === 0) {
      chatsApi
        .users()
        .then((users: any[]) => setAllUsers(users))
        .catch(() => {});
    }
    if (view === "starred") {
      loadStarredMessages();
    }
  }, [view]);

  useEffect(() => {
    if (blockedUsers.length > 0 && allUsers.length > 0) {
      setBlockedUsernames(allUsers.filter((u) => blockedUsers.includes(u.id)));
    }
  }, [blockedUsers, allUsers]);

  useEffect(() => {
    if (view === "invite") {
      launchApi
        .getInviteCode()
        .then((d: any) => setInviteCode(d.referralCode))
        .catch(() => setInviteCode("error"));
    }
    if (view === "storage" && !storageInfo) {
      launchApi
        .getStorage()
        .then((d: any) => setStorageInfo(d))
        .catch(() => {});
    }
    if ((view === "ai" || view === "storage") && tierName === null) {
      launchApi
        .getSubscription()
        .then((s: any) => setTierName(s?.effectiveTier || s?.tier || "free"))
        .catch(() => setTierName("free"));
    }
  }, [view]);

  const renderVisibilityRow = (
    label: string,
    description: string,
    currentValue: string,
    field: string,
  ) => (
    <div className="px-4 py-3 border-b border-gray-800/50">
      <p className="text-white text-sm">{label}</p>
      <p className="text-gray-500 text-xs mt-0.5 mb-2">{description}</p>
      <select
        value={currentValue}
        onChange={(e) => handleVisibilityChange(field, e.target.value)}
        className="w-full px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 text-sm focus:outline-none focus:border-green-500 appearance-none cursor-pointer"
      >
        {VISIBILITY_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );

  if (view === "blocked") {
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <SettingsHeader
          title="Blocked Contacts"
          onBack={() => setView("privacy")}
        />
        <div className="p-3 border-b border-gray-800">
          <input
            type="text"
            value={blockSearch}
            onChange={(e) => setBlockSearch(e.target.value)}
            placeholder="Search contacts to block..."
            className="w-full px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 text-sm focus:outline-none focus:border-green-500"
          />
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">
          {blockedUsernames.length > 0 && (
            <div className="p-3">
              <p className="text-gray-500 text-xs font-medium uppercase tracking-wide mb-2">
                Blocked
              </p>
              {blockedUsernames.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between py-2"
                >
                  <span className="text-white text-sm">@{u.username}</span>
                  <button
                    onClick={() => handleUnblockUser(u.id)}
                    className="text-red-400 text-xs hover:underline"
                  >
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="p-3">
            <p className="text-gray-500 text-xs font-medium uppercase tracking-wide mb-2">
              All Contacts
            </p>
            {allUsers
              .filter(
                (u) =>
                  !blockedUsers.includes(u.id) &&
                  u.username.toLowerCase().includes(blockSearch.toLowerCase()),
              )
              .map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between py-2"
                >
                  <span className="text-white text-sm">@{u.username}</span>
                  <button
                    onClick={() => handleBlockUser(u.id)}
                    className="text-red-400 text-xs hover:underline"
                  >
                    Block
                  </button>
                </div>
              ))}
          </div>
        </div>
      </div>
    );
  }

  if (view === "privacy") {
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <SettingsHeader title="Privacy" onBack={() => setView("main")} />
        <div className="flex-1 min-h-0 overflow-y-auto">
          {msg && (
            <div className="px-4 py-2 bg-green-600/20 text-green-400 text-xs text-center">
              {msg}
            </div>
          )}

          <div className="p-3 border-b border-gray-800">
            <h3 className="text-gray-500 text-xs font-medium uppercase tracking-wide">
              Who can see my personal info
            </h3>
          </div>

          {renderVisibilityRow(
            "Last seen and online",
            "Control who can see when you were last online",
            lastSeenVis,
            "lastSeen",
          )}
          {renderVisibilityRow(
            "Profile picture",
            "Control who can see your profile picture",
            profilePicVis,
            "profilePic",
          )}
          {renderVisibilityRow(
            "About",
            "Control who can see your About info",
            aboutVis,
            "about",
          )}
          {renderVisibilityRow(
            "Status",
            "Control who can see your status updates",
            statusVis,
            "status",
          )}

          <div className="px-4 py-3 border-b border-gray-800/50">
            <p className="text-white text-sm">Read receipts</p>
            <p className="text-gray-500 text-xs mt-0.5 mb-2">
              If turned off, you won&apos;t send or receive read receipts. Read
              receipts are always sent for group chats.
            </p>
            <div className="flex items-center justify-end">
              <button
                onClick={handleToggleReadReceipts}
                className={`w-10 h-5 rounded-full relative transition-colors flex-shrink-0 ${readReceipts ? "bg-green-600" : "bg-gray-700"}`}
              >
                <div
                  className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-all ${readReceipts ? "left-5" : "left-0.5"}`}
                />
              </button>
            </div>
          </div>

          <button
            onClick={() => setView("blocked")}
            className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-800/50 transition-colors border-b border-gray-800/50"
          >
            <div>
              <p className="text-white text-sm text-left">Blocked contacts</p>
              <p className="text-gray-500 text-xs mt-0.5">
                {blockedUsers.length} blocked
              </p>
            </div>
            <svg
              className="w-4 h-4 text-gray-500"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 5l7 7-7 7"
              />
            </svg>
          </button>

          <div className="p-3 border-b border-gray-800">
            <h3 className="text-gray-500 text-xs font-medium uppercase tracking-wide">
              More protection
            </h3>
          </div>

          <button
            onClick={() => setView("applock")}
            className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-800/50 transition-colors border-b border-gray-800/50"
          >
            <div>
              <p className="text-white text-sm text-left">App lock</p>
              <p className="text-gray-500 text-xs mt-0.5">
                Require a PIN to open Flopram
              </p>
            </div>
            <svg
              className="w-4 h-4 text-gray-500"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 5l7 7-7 7"
              />
            </svg>
          </button>

          <button
            onClick={() => {
              setView("devices");
              handleLoadDevices();
            }}
            className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-800/50 transition-colors border-b border-gray-800/50"
          >
            <div>
              <p className="text-white text-sm text-left">Linked devices</p>
              <p className="text-gray-500 text-xs mt-0.5">
                Sessions signed in as you
              </p>
            </div>
            <svg
              className="w-4 h-4 text-gray-500"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 5l7 7-7 7"
              />
            </svg>
          </button>

          <div className="px-4 py-3 border-b border-gray-800/50">
            <p className="text-white text-sm">Disappearing messages</p>
            <p className="text-gray-500 text-xs mt-0.5 mb-2">
              Default message timer. Start new chats with disappearing messages
              set to the duration you select. This setting will not affect your
              existing chats.
            </p>
            <div className="grid grid-cols-2 gap-1">
              {DISAPPEARING_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => handleDisappearingChange(opt.value)}
                  className={`px-2 py-1.5 rounded-lg text-xs transition-colors ${defaultDisappearing === opt.value ? "bg-green-600 text-white" : "bg-gray-800 text-gray-400 hover:bg-gray-700"}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="px-4 py-3 border-b border-gray-800/50">
            <p className="text-white text-sm">Groups</p>
            <p className="text-gray-500 text-xs mt-0.5 mb-2">
              Who can add me to groups. This doesn&apos;t apply to community
              announcement groups. If you&apos;re added to a community,
              you&apos;ll always be added to a community announcement group.
            </p>
            <select
              value={groupsVis}
              onChange={(e) => handleVisibilityChange("groups", e.target.value)}
              className="w-full px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 text-sm focus:outline-none focus:border-green-500 appearance-none cursor-pointer"
            >
              {GROUPS_VISIBILITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={() => setView("blocked")}
            className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-800/50 transition-colors border-b border-gray-800/50"
          >
            <div>
              <p className="text-white text-sm text-left">Blocked contacts</p>
              <p className="text-gray-500 text-xs mt-0.5">
                {blockedUsers.length} blocked
              </p>
            </div>
            <svg
              className="w-4 h-4 text-gray-500"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 5l7 7-7 7"
              />
            </svg>
          </button>
        </div>
      </div>
    );
  }

  if (view === "notifications") {
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <SettingsHeader title="Notifications" onBack={() => setView("main")} />
        <div className="flex-1 min-h-0 overflow-y-auto">
          {msg && (
            <div className="px-4 py-2 bg-green-600/20 text-green-400 text-xs text-center">
              {msg}
            </div>
          )}

          {nativePerm === "denied" && (
            <div className="px-4 py-3 border-b border-gray-800/50">
              <div className="bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2.5">
                <p className="text-amber-400 text-xs font-medium">
                  Notifications are turned off for Flopram
                </p>
                <p className="text-gray-500 text-xs mt-0.5">
                  Messages and calls can't alert you until permission is
                  granted.
                </p>
                <button
                  onClick={async () => {
                    const ok = await requestNativeNotificationPermission();
                    setNativePerm(ok ? "granted" : "denied");
                    showMsg(
                      ok
                        ? "Notifications enabled"
                        : "Still blocked — allow them from Android Settings → Apps → Flopram → Notifications",
                    );
                  }}
                  className="mt-2 px-3 py-1.5 bg-green-600 text-white rounded-lg text-xs font-medium hover:bg-green-500"
                >
                  Turn on notifications
                </button>
              </div>
            </div>
          )}

          <div className="px-4 py-3 border-b border-gray-800/50">
            <p className="text-white text-sm">Notifications</p>
            <p className="text-gray-500 text-xs mt-0.5 mb-2">
              Receive desktop notifications for new messages and background
              alerts.
            </p>
            {typeof window !== "undefined" && "Notification" in window ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-gray-400 text-xs">
                    Browser permission:{" "}
                    {permission === "granted"
                      ? "Enabled"
                      : permission === "denied"
                        ? "Blocked"
                        : "Not set"}
                  </span>
                  <button
                    onClick={handleTogglePushAlerts}
                    className="px-3 py-1.5 bg-green-600 text-white rounded-lg text-xs font-medium hover:bg-green-500"
                  >
                    {permission === "granted"
                      ? pushEnabled
                        ? "Disable"
                        : "Enable"
                      : "Enable"}
                  </button>
                </div>
                {!supported && (
                  <p className="text-gray-600 text-xs">
                    Notifications are not supported in this browser.
                  </p>
                )}
              </div>
            ) : (
              <p className="text-gray-600 text-xs">
                Not supported in this browser
              </p>
            )}
          </div>

          <div className="px-4 py-3 border-b border-gray-800/50 space-y-4">
            <div>
              <p className="text-white text-sm">Show notification banner</p>
              <select
                value={notifPrefs.banner}
                onChange={(e) =>
                  handleNotifPref(
                    "banner",
                    e.target.value as NotifPrefs["banner"],
                  )
                }
                className="mt-2 w-full px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 text-sm focus:outline-none focus:border-green-500 appearance-none cursor-pointer"
              >
                <option value="always">Always</option>
                <option value="app-open">Only when app is open</option>
                <option value="never">Never</option>
              </select>
            </div>
            <div>
              <p className="text-white text-sm">
                Show taskbar notification badge
              </p>
              <select
                value={notifPrefs.taskbarBadge}
                onChange={(e) =>
                  handleNotifPref(
                    "taskbarBadge",
                    e.target.value as NotifPrefs["taskbarBadge"],
                  )
                }
                className="mt-2 w-full px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 text-sm focus:outline-none focus:border-green-500 appearance-none cursor-pointer"
              >
                <option value="always">Always</option>
                <option value="app-open">Only when app is open</option>
                <option value="never">Never</option>
              </select>
            </div>
          </div>

          <div className="px-4 py-1 border-b border-gray-800/50">
            {(
              [
                ["messages", "Messages"],
                ["groups", "Groups"],
                ["status", "Status"],
                ["calls", "Calls"],
              ] as const
            ).map(([key, label]) => (
              <div
                key={key}
                className="flex items-center justify-between py-3 border-b border-gray-800/30 last:border-b-0"
              >
                <span className="text-white text-sm">{label}</span>
                <button
                  onClick={() => handleNotifPref(key, !notifPrefs[key])}
                  className={`w-10 h-5 rounded-full relative transition-colors flex-shrink-0 ${notifPrefs[key] ? "bg-green-600" : "bg-gray-700"}`}
                >
                  <div
                    className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-all ${notifPrefs[key] ? "left-5" : "left-0.5"}`}
                  />
                </button>
              </div>
            ))}
          </div>

          <div className="px-4 py-3 border-b border-gray-800/50 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-white text-sm">Show previews</p>
              <p className="text-gray-500 text-xs mt-0.5">
                Preview message text inside message notifications.
              </p>
            </div>
            <button
              onClick={() => handleNotifPref("previews", !notifPrefs.previews)}
              className={`w-10 h-5 rounded-full relative transition-colors flex-shrink-0 ${notifPrefs.previews ? "bg-green-600" : "bg-gray-700"}`}
            >
              <div
                className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-all ${notifPrefs.previews ? "left-5" : "left-0.5"}`}
              />
            </button>
          </div>

          <div className="px-4 py-3 border-b border-gray-800/50 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-white text-sm">
                Play sound for outgoing messages
              </p>
              <p className="text-gray-500 text-xs mt-0.5">
                Short confirmation tone when your message is sent.
              </p>
            </div>
            <button
              onClick={() => {
                handleNotifPref("outgoingSound", !notifPrefs.outgoingSound);
                if (!notifPrefs.outgoingSound) playOutgoingPing();
              }}
              className={`w-10 h-5 rounded-full relative transition-colors flex-shrink-0 ${notifPrefs.outgoingSound ? "bg-green-600" : "bg-gray-700"}`}
            >
              <div
                className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-all ${notifPrefs.outgoingSound ? "left-5" : "left-0.5"}`}
              />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (view === "storage") {
    const used = storageInfo?.used ?? 0;
    const limit = storageInfo?.limit ?? null;
    const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
    const fmtMB = (b: number) => {
      if (b < 1024) return `${b} B`;
      if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
      if (b < 1024 * 1024 * 1024) return `${(b / 1024 / 1024).toFixed(1)} MB`;
      return `${(b / 1024 / 1024 / 1024).toFixed(2)} GB`;
    };
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <SettingsHeader title="Data & Storage" onBack={() => setView("main")} />
        <div className="flex-1 min-h-0 overflow-y-auto">
          {msg && (
            <div className="px-4 py-2 bg-green-600/20 text-green-400 text-xs text-center">
              {msg}
            </div>
          )}

          <div className="m-3 p-4 rounded-2xl bg-white/[0.04] border border-white/[0.06]">
            <div className="flex items-baseline justify-between">
              <p className="text-white text-sm font-medium">Media storage</p>
              <p className="text-white/50 text-xs tabular-nums">
                {fmtMB(used)}{limit ? ` of ${fmtMB(limit)}` : " used"}
              </p>
            </div>
            {limit ? (
              <div className="mt-3 h-2 rounded-full bg-white/[0.07] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#2f7bff] to-[#22d3ee] transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
            ) : (
              <p className="text-white/40 text-xs mt-2">Unlimited on your plan.</p>
            )}
            {limit && (
              <button
                onClick={() => setView("subscription")}
                className="mt-3 text-xs text-cyan-300 hover:text-white transition-colors"
              >
                Need more space? See plans →
              </button>
            )}
          </div>

          <div className="mx-3 mb-3 p-4 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-white text-sm">Link previews</p>
              <p className="text-gray-500 text-xs mt-0.5">
                When off, links in messages won&apos;t generate rich previews
                or fetch remote content.
              </p>
            </div>
            <button
              onClick={handleToggleLinkPreviews}
              className={`w-10 h-5 rounded-full relative transition-colors flex-shrink-0 ${!linkPreviewsOff ? "bg-green-600" : "bg-gray-700"}`}
            >
              <div
                className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-all ${!linkPreviewsOff ? "left-5" : "left-0.5"}`}
              />
            </button>
          </div>
          <p className="px-4 pb-4 text-[11px] text-white/30">
            Photos, videos and files you send count toward your quota.
          </p>
        </div>
      </div>
    );
  }

  if (view === "calls") {
    const prefs = getNotifPrefs();
    const CallToggle = ({ on, onClick }: { on: boolean; onClick: () => void }) => (
      <button onClick={onClick} className={`w-10 h-5 rounded-full relative transition-colors flex-shrink-0 ${on ? "bg-green-600" : "bg-gray-700"}`}>
        <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-all ${on ? "left-5" : "left-0.5"}`} />
      </button>
    );
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <SettingsHeader title="Calls" onBack={() => setView("main")} />
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="m-3 rounded-2xl bg-white/[0.03] border border-white/[0.06] divide-y divide-white/[0.05]">
            <div className="p-4 flex items-center justify-between gap-3">
              <div><p className="text-sm font-medium text-white">Receive calls</p><p className="text-xs text-white/45 mt-0.5">Off silently declines incoming calls</p></div>
              <CallToggle on={prefs.calls} onClick={() => setNotifPref("calls", !prefs.calls)} />
            </div>
            <div className="p-4 flex items-center justify-between gap-3">
              <div><p className="text-sm font-medium text-white">Ringtone</p><p className="text-xs text-white/45 mt-0.5">Sound when someone calls you</p></div>
              <CallToggle on={prefs.ringtone} onClick={() => setNotifPref("ringtone", !prefs.ringtone)} />
            </div>
            <div className="p-4 flex items-center justify-between gap-3">
              <div><p className="text-sm font-medium text-white">Vibration</p><p className="text-xs text-white/45 mt-0.5">Vibrate on incoming calls (mobile)</p></div>
              <CallToggle on={prefs.vibrate} onClick={() => setNotifPref("vibrate", !prefs.vibrate)} />
            </div>
            <div className="p-4">
              <button
                onClick={() => { const stop = startRingtone({ sound: prefs.ringtone, vibrate: prefs.vibrate }); setTimeout(stop, 2600); }}
                className="w-full py-2.5 rounded-full bg-cyan-400/[0.08] border border-cyan-300/20 text-cyan-200 text-sm font-medium hover:bg-cyan-400/[0.14] transition-colors"
              >
                Test ringtone
              </button>
            </div>
          </div>
          <div className="mx-3 mb-3 p-4 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-white text-sm">Protect IP address</p>
              <p className="text-gray-500 text-xs mt-0.5">
                Relay calls through Flopram servers to hide your IP from other callers.
              </p>
            </div>
            <button
              onClick={handleToggleProtectIp}
              className={`w-10 h-5 rounded-full relative transition-colors flex-shrink-0 ${protectIp ? "bg-green-600" : "bg-gray-700"}`}
            >
              <div
                className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-all ${protectIp ? "left-5" : "left-0.5"}`}
              />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (view === "ai") {
    const premium = tierName && tierName !== "free";
    const rows = [
      { title: "Smart replies", body: "Short reply ideas under new messages.", state: "On" },
      { title: "Tone rewrite", body: "Restyle a draft before sending.", state: "On" },
      { title: "Summaries & drafts", body: "Catch up or answer from the AI tab.", state: "On" },
      { title: "Message translation", body: premium ? `Included on your ${tierName} plan.` : "Needs Flopram Premium.", state: premium ? "On" : "Premium" },
    ];
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <SettingsHeader title="Flopram AI" onBack={() => setView("main")} />
        <div className="flex-1 min-h-0 overflow-y-auto p-3">
          <div className="p-4 rounded-2xl bg-gradient-to-br from-[#2f7bff]/[0.12] to-[#22d3ee]/[0.06] border border-cyan-300/15 mb-2">
            <p className="text-white text-sm font-medium">Your conversations, understood</p>
            <p className="text-white/45 text-xs mt-1 leading-relaxed">
              Flopram AI works inside your chats and the AI tab. It only reads what it needs for the task you ask for.
            </p>
          </div>
          <div className="rounded-2xl bg-white/[0.03] border border-white/[0.06] divide-y divide-white/[0.05]">
            {rows.map((r) => (
              <div key={r.title} className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white">{r.title}</p>
                  <p className="text-xs text-white/45 mt-0.5">{r.body}</p>
                </div>
                <span className={`px-2.5 py-1 rounded-full text-[11px] font-medium flex-shrink-0 ${r.state === "On" ? "bg-emerald-500/10 border border-emerald-500/20 text-emerald-300" : "bg-amber-500/10 border border-amber-500/20 text-amber-300"}`}>
                  {r.state}
                </span>
              </div>
            ))}
          </div>
          {!premium && (
            <button
              onClick={() => setView("subscription")}
              className="mt-2 w-full py-3 rounded-full bg-gradient-to-r from-[#2f7bff] to-[#0ea5e9] text-white text-sm font-semibold hover:brightness-110 transition-all"
            >
              Unlock translation with Premium
            </button>
          )}
        </div>
      </div>
    );
  }

  if (view === "applock") {
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <SettingsHeader title="App Lock" onBack={() => setView("main")} />
        <div className="flex-1 min-h-0 overflow-y-auto">
          {msg && (
            <div className="px-4 py-2 bg-green-600/20 text-green-400 text-xs text-center">
              {msg}
            </div>
          )}

          <div className="p-4">
            <ProfileCard user={user} />
          </div>

          <div className="p-4 border-b border-gray-800">
            <h3 className="text-gray-400 text-xs font-medium uppercase tracking-wide mb-3">
              Require password to unlock Flopram
            </h3>
            <div className="flex items-center justify-between mb-4">
              <p className="text-white text-sm">Enable app lock</p>
              <button
                onClick={handleToggleAppLock}
                className={`w-10 h-5 rounded-full relative transition-colors flex-shrink-0 ${user?.appLockEnabled ? "bg-green-600" : "bg-gray-700"}`}
              >
                <div
                  className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-all ${user?.appLockEnabled ? "left-5" : "left-0.5"}`}
                />
              </button>
            </div>

            {!user?.appLockEnabled && (
              <div className="space-y-2">
                <input
                  type="password"
                  placeholder="6-digit PIN"
                  maxLength={6}
                  value={appLockPin}
                  onChange={(e) =>
                    setAppLockPin(e.target.value.replace(/\D/g, ""))
                  }
                  className="w-full px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 text-sm focus:outline-none focus:border-green-500"
                />
                <input
                  type="password"
                  placeholder="Confirm PIN"
                  maxLength={6}
                  value={appLockConfirm}
                  onChange={(e) =>
                    setAppLockConfirm(e.target.value.replace(/\D/g, ""))
                  }
                  className="w-full px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 text-sm focus:outline-none focus:border-green-500"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (view === "advanced") {
    if (labsView) {
      return (
        <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
          <Labs onBack={() => setLabsView(false)} />
        </div>
      );
    }
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <SettingsHeader title="Advanced" onBack={() => setView("main")} />
        <div className="flex-1 min-h-0 overflow-y-auto">
          {msg && (
            <div className="px-4 py-2 bg-green-600/20 text-green-400 text-xs text-center">
              {msg}
            </div>
          )}

          <button
            onClick={() => setLabsView(true)}
            className="w-full text-left px-4 py-4 border-b border-gray-800/50 hover:bg-white/[0.03] transition-colors"
          >
            <div className="flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-gray-400" />
              <p className="text-white text-sm">Labs</p>
            </div>
            <p className="text-gray-500 text-xs mt-0.5">
              Ghost Mode, Honeypot CTF, Insights, Integrity Chain &
              Hyper-Locale.
            </p>
          </button>

          <MobileAppUpdater />
          <ConnectionDiagnostics />
        </div>
      </div>
    );
  }

  if (view === "devices") {
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <SettingsHeader title="Linked Devices" onBack={() => setView("main")} />
        <div className="flex-1 min-h-0 overflow-y-auto p-3">
          <div className="p-3 mb-2 bg-gray-800/50 rounded-lg border border-gray-700/50">
            <p className="text-white text-xs font-medium">Link a new device</p>
            <p className="text-gray-500 text-[11px] mt-0.5">
              Scan the QR on the new device — or enter its 8-character code to approve it.
            </p>
            <button
              onClick={() => setShowScanner(true)}
              className="mt-2 w-full py-2.5 bg-green-600 text-white rounded-lg text-xs font-medium hover:bg-green-500 transition-colors flex items-center justify-center gap-2"
            >
              <ScanLine className="w-4 h-4" />
              Scan QR code
            </button>
            <input
              value={linkCode}
              onChange={(e) => setLinkCode(e.target.value.toUpperCase().replace(/[^A-Z2-9-]/g, "").slice(0, 9))}
              placeholder="XXXX-XXXX"
              autoComplete="off"
              spellCheck={false}
              className="mt-2 w-full px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white text-sm font-mono tracking-[0.2em] text-center placeholder:text-gray-600 focus:outline-none focus:border-green-500"
            />
            <div className="flex gap-2 mt-2">
              <button
                onClick={() => handleApproveDevice()}
                disabled={linkBusy}
                className="flex-1 py-2 bg-green-600 text-white rounded-lg text-xs font-medium hover:bg-green-500 transition-colors disabled:opacity-50"
              >
                {linkBusy ? "Working…" : "Approve & link"}
              </button>
              <button
                onClick={handleDenyDevice}
                disabled={linkBusy}
                className="flex-1 py-2 bg-gray-700 text-gray-300 rounded-lg text-xs font-medium hover:bg-gray-600 transition-colors disabled:opacity-50"
              >
                Decline
              </button>
            </div>
          </div>
          {devices.length === 0 ? (
            <p className="text-gray-500 text-xs text-center mt-4">
              No linked devices
            </p>
          ) : (
            <div className="space-y-2">
              {devices.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between p-3 bg-gray-800/50 rounded-lg"
                >
                  <div className="flex items-center gap-3">
                    <Monitor className="w-5 h-5 text-gray-400" />
                    <div>
                      <p className="text-white text-xs">
                        {d.userAgent || "Flopram Web"}
                      </p>
                      <p className="text-gray-500 text-[10px]">
                        Last active:{" "}
                        {new Date(d.lastSeenAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => handleRevokeDevice(d.id)}
                    className="text-red-400 text-xs hover:underline"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
        {showScanner && (
          <QRScanner onDecode={handleScanDecode} onClose={() => setShowScanner(false)} />
        )}
      </div>
    );
  }

  if (view === "account") {
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <SettingsHeader title="Account" onBack={() => setView("main")} />
        <div className="flex-1 min-h-0 overflow-y-auto">
          {msg && (
            <div className="px-4 py-2 bg-green-600/20 text-green-400 text-xs text-center">
              {msg}
            </div>
          )}

          <div className="p-4 border-b border-gray-800">
            <h3 className="text-gray-400 text-xs font-medium uppercase tracking-wide mb-3">
              Custom Status
            </h3>
            <input
              type="text"
              maxLength={100}
              value={statusDraft}
              onChange={(e) => setStatusDraft(e.target.value)}
              placeholder="What's happening?"
              className="w-full px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 text-sm focus:outline-none focus:border-green-500"
            />
            <button
              onClick={async () => {
                try {
                  await authApi.updateProfile({
                    customStatus: statusDraft.trim() || null,
                  } as any);
                  const fullUser = {
                    ...user,
                    customStatus: statusDraft.trim() || null,
                  };
                  localStorage.setItem("user", JSON.stringify(fullUser));
                  if (updateUser) updateUser(fullUser as User);
                  showMsg("Status updated");
                } catch {
                  showMsg("Failed to update status");
                }
              }}
              className="mt-2 w-full py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-500"
            >
              Save status
            </button>
          </div>

          <div className="p-4 border-b border-gray-800">
            <h3 className="text-gray-400 text-xs font-medium uppercase tracking-wide mb-3">
              Security Notifications
            </h3>
            <div className="flex items-center justify-between">
              <p className="text-white text-sm">
                Alert when contacts&apos; security codes change
              </p>
              <button
                onClick={async () => {
                  const newVal = !securityNotifications;
                  setSecurityNotifications(newVal);
                  try {
                    await authApi.setSecurityNotifications(newVal);
                    const fullUser = { ...user, securityNotifications: newVal };
                    localStorage.setItem("user", JSON.stringify(fullUser));
                    if (updateUser) updateUser(fullUser as User);
                    showMsg("Updated");
                  } catch {
                    showMsg("Failed to update setting");
                  }
                }}
                className={`w-10 h-5 rounded-full relative transition-colors ${securityNotifications ? "bg-green-600" : "bg-gray-700"}`}
              >
                <div
                  className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-all ${securityNotifications ? "left-5" : "left-0.5"}`}
                />
              </button>
            </div>
          </div>

          <div className="p-4 border-b border-gray-800">
            <h3 className="text-gray-400 text-xs font-medium uppercase tracking-wide mb-3">
              Two-Step Verification
            </h3>
            {twoFactorEnabled ? (
              <div>
                <p className="text-green-400 text-sm mb-2">Enabled</p>
                <button
                  onClick={handleToggleTwoFactor}
                  className="text-red-400 text-sm hover:underline"
                >
                  Disable
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <input
                  type="password"
                  placeholder="6-digit PIN"
                  maxLength={6}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                  className="w-full px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 text-sm focus:outline-none focus:border-green-500"
                />
                <input
                  type="email"
                  placeholder="Recovery email (optional)"
                  value={recoveryEmail}
                  onChange={(e) => setRecoveryEmail(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 text-sm focus:outline-none focus:border-green-500"
                />
                <button
                  onClick={handleToggleTwoFactor}
                  className="w-full py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-500"
                >
                  Enable Two-Step Verification
                </button>
              </div>
            )}
          </div>

          <div className="p-4 border-b border-gray-800">
            <h3 className="text-gray-400 text-xs font-medium uppercase tracking-wide mb-3">
              Phone Number
            </h3>
            {!editingPhone && user?.phone && (
              <p className="text-white text-sm mb-2">{user.phone}</p>
            )}
            <h3 className="text-gray-400 text-xs font-medium uppercase tracking-wide mb-3">
              Change Number
            </h3>
            {editingPhone ? (
              <div className="space-y-2">
                <input
                  type="tel"
                  placeholder="New phone number"
                  value={newNumber}
                  onChange={(e) => setNewNumber(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 text-sm focus:outline-none focus:border-green-500"
                />
                <div className="flex gap-2">
                  <button
                    onClick={handleChangeNumber}
                    className="flex-1 py-2 bg-green-600 text-white rounded-lg text-sm"
                  >
                    Save
                  </button>
                  <button
                    onClick={() => setEditingPhone(false)}
                    className="flex-1 py-2 bg-gray-700 text-white rounded-lg text-sm"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setEditingPhone(true)}
                className="text-green-400 text-sm hover:underline"
              >
                Change number
              </button>
            )}
          </div>

          <div className="p-4 border-b border-gray-800">
            <h3 className="text-gray-400 text-xs font-medium uppercase tracking-wide mb-3">
              Request Account Info
            </h3>
            <p className="text-gray-500 text-xs mb-2">
              Download a report of your account details.
            </p>
            <button
              onClick={handleRequestInfo}
              className="text-green-400 text-sm hover:underline"
            >
              Request report
            </button>
          </div>

          <div className="p-4">
            <h3 className="text-red-400 text-xs font-medium uppercase tracking-wide mb-3">
              Delete Account
            </h3>
            {showDeleteConfirm ? (
              <div className="space-y-2">
                <p className="text-gray-400 text-xs">
                  This permanently deletes your account, messages, and removes
                  you from all groups.
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={handleDeleteAccount}
                    className="flex-1 py-2 bg-red-600 text-white rounded-lg text-sm font-medium"
                  >
                    Delete
                  </button>
                  <button
                    onClick={() => setShowDeleteConfirm(false)}
                    className="flex-1 py-2 bg-gray-700 text-white rounded-lg text-sm"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setShowDeleteConfirm(true)}
                className="text-red-400 text-sm hover:underline"
              >
                Delete my account
              </button>
            )}
          </div>

          <div className="p-4 border-b border-gray-800">
            <h3 className="text-gray-400 text-xs font-medium uppercase tracking-wide mb-1">
              More of yours
            </h3>
            <button
              onClick={() => setView("business")}
              className="w-full py-2.5 flex items-center justify-between text-left"
            >
              <span className="text-white text-sm">Business profile</span>
              <ChevronRight className="w-4 h-4 text-gray-500" />
            </button>
            <button
              onClick={() => goView("orders")}
              className="w-full py-2.5 flex items-center justify-between text-left"
            >
              <span className="text-white text-sm">Orders</span>
              <ChevronRight className="w-4 h-4 text-gray-500" />
            </button>
            <button
              onClick={() => goView("activity")}
              className="w-full py-2.5 flex items-center justify-between text-left"
            >
              <span className="text-white text-sm">Activity</span>
              <ChevronRight className="w-4 h-4 text-gray-500" />
            </button>
            <button
              onClick={() => goView("bookings")}
              className="w-full py-2.5 flex items-center justify-between text-left"
            >
              <span className="text-white text-sm">Bookings</span>
              <ChevronRight className="w-4 h-4 text-gray-500" />
            </button>
            <button
              onClick={() => goView("notifications-list")}
              className="w-full py-2.5 flex items-center justify-between text-left"
            >
              <span className="text-white text-sm">Notifications</span>
              <ChevronRight className="w-4 h-4 text-gray-500" />
            </button>
            <button
              onClick={() => setView("starred")}
              className="w-full py-2.5 flex items-center justify-between text-left"
            >
              <span className="text-white text-sm">Starred messages</span>
              <ChevronRight className="w-4 h-4 text-gray-500" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (view === "payments") {
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <div className="px-4 py-3 border-b border-white/[0.06] bg-[#050508]/80 backdrop-blur-xl flex items-center gap-3">
          <button
            onClick={() => setView("main")}
            className="w-8 h-8 -ml-1 rounded-full bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-white/60 hover:text-white hover:bg-white/[0.08] active:scale-[0.96] transition-all"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15 19l-7-7 7-7"
              />
            </svg>
          </button>
          <h2 className="text-[15px] font-semibold text-white">Payments</h2>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          <div className="bg-gray-800/50 rounded-xl p-4 text-center">
            <p className="text-gray-400 text-xs uppercase tracking-wide">
              Balance
            </p>
            <p className="text-white text-2xl font-bold mt-1">
              ${paymentBalance.toFixed(2)}
            </p>
          </div>
          <div className="bg-gray-800/30 rounded-xl p-3 space-y-2">
            <p className="text-white text-sm font-medium">Top up balance</p>
            <div className="flex gap-2">
              <input
                type="number"
                placeholder="Amount"
                value={depositAmount}
                onChange={(e) => setDepositAmount(e.target.value)}
                step="0.01"
                min="0"
                className="flex-1 px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 text-sm"
              />
              <button
                onClick={async () => {
                  const amt = parseFloat(depositAmount);
                  if (!amt || amt <= 0) {
                    showMsg("Enter a valid amount");
                    return;
                  }
                  setDepositing(true);
                  try {
                    await paymentsApi.deposit(amt);
                    setDepositAmount("");
                    showMsg("Deposit successful");
                    loadPayments();
                  } catch (err: any) {
                    showMsg(err.message);
                  } finally {
                    setDepositing(false);
                  }
                }}
                disabled={depositing}
                className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 transition-colors disabled:opacity-50"
              >
                {depositing ? "..." : "Deposit"}
              </button>
            </div>
            <p className="text-gray-600 text-[10px]">
              Demo top-up. No real money is involved.
            </p>
          </div>
          <div className="bg-gray-800/30 rounded-xl p-3 space-y-2">
            <p className="text-white text-sm font-medium">Send Payment</p>
            <input
              type="text"
              placeholder="Recipient user ID"
              value={sendToUserId}
              onChange={(e) => setSendToUserId(e.target.value)}
              className="w-full px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 text-sm"
            />
            <input
              type="number"
              placeholder="Amount"
              value={sendAmount}
              onChange={(e) => setSendAmount(e.target.value)}
              step="0.01"
              min="0"
              className="w-full px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 text-sm"
            />
            <input
              type="text"
              placeholder="Note (optional)"
              value={sendNote}
              onChange={(e) => setSendNote(e.target.value)}
              className="w-full px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 text-sm"
            />
            <button
              onClick={async () => {
                if (!sendToUserId || !sendAmount) return;
                try {
                  await paymentsApi.send({
                    toUserId: sendToUserId,
                    amount: parseFloat(sendAmount),
                    note: sendNote || undefined,
                  });
                  setSendToUserId("");
                  setSendAmount("");
                  setSendNote("");
                  showMsg("Payment sent");
                  loadPayments();
                } catch (err: any) {
                  showMsg(err.message);
                }
              }}
              className="w-full py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 transition-colors"
            >
              Send
            </button>
          </div>
          {payments.length > 0 && (
            <div>
              <p className="text-white text-sm font-medium mb-2">
                Recent Transactions
              </p>
              <div className="space-y-2">
                {payments.map((p: any) => (
                  <div
                    key={p.id}
                    className="bg-gray-800/30 rounded-lg p-3 flex items-center justify-between"
                  >
                    <div>
                      <p className="text-white text-sm">
                        {p.fromUserId === user?.id
                          ? `To ${p.toUser?.username}`
                          : `From ${p.fromUser?.username}`}
                      </p>
                      {p.note && (
                        <p className="text-gray-400 text-xs">{p.note}</p>
                      )}
                    </div>
                    <span
                      className={`text-sm font-medium ${p.fromUserId === user?.id ? "text-red-400" : "text-green-400"}`}
                    >
                      {p.fromUserId === user?.id ? "-" : "+"}$
                      {p.amount.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        {msg && (
          <p className="text-green-400 text-xs text-center py-2">{msg}</p>
        )}
      </div>
    );
  }

  if (view === "subscription") {
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <div className="flex items-center gap-3 px-4 py-3 bg-[#050508]/80 border-b border-white/[0.06] backdrop-blur-xl">
          <button
            onClick={() => setView("main")}
            className="w-8 h-8 -ml-1 rounded-full bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-white/60 hover:text-white hover:bg-white/[0.08] active:scale-[0.96] transition-all"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h2 className="text-[15px] font-semibold text-white">Subscription</h2>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto p-4">
          <SubscriptionPanel />
        </div>
      </div>
    );
  }

  if (view === "business") {
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <div className="flex items-center gap-3 px-4 py-3 bg-[#050508]/80 border-b border-white/[0.06] backdrop-blur-xl">
          <button
            onClick={() => setView("main")}
            className="w-8 h-8 -ml-1 rounded-full bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-white/60 hover:text-white hover:bg-white/[0.08] active:scale-[0.96] transition-all"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h2 className="text-[15px] font-semibold text-white">
            Business Profile
          </h2>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto p-4">
          <BusinessSetup onChat={onOpenChat} />
        </div>
      </div>
    );
  }

  if (view === "orders") {
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <div className="flex items-center gap-3 px-4 py-3 bg-[#050508]/80 border-b border-white/[0.06] backdrop-blur-xl">
          <button
            onClick={() => setView("main")}
            aria-label="Back to settings"
            className="w-8 h-8 -ml-1 rounded-full bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-white/60 hover:text-white hover:bg-white/[0.08] active:scale-[0.96] transition-all"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h2 className="text-[15px] font-semibold text-white">
            Your orders
          </h2>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">
          <OrdersView
            layout="embedded"
            onChat={(owner) => onOpenChat?.(owner)}
            initialSelectedId={deepOrderId}
          />
        </div>
      </div>
    );
  }

  if (view === "bookings") {
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <div className="flex items-center gap-3 px-4 py-3 bg-[#050508]/80 border-b border-white/[0.06] backdrop-blur-xl">
          <button
            onClick={() => setView("main")}
            aria-label="Back to settings"
            className="w-8 h-8 -ml-1 rounded-full bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-white/60 hover:text-white hover:bg-white/[0.08] active:scale-[0.96] transition-all"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h2 className="text-[15px] font-semibold text-white">
            Your bookings
          </h2>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">
          <BookingsView
            layout="embedded"
            onChat={(owner) => onOpenChat?.(owner)}
            initialSelectedId={deepBookingId}
          />
        </div>
      </div>
    );
  }

  if (view === "activity") {
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <div className="flex items-center gap-3 px-4 py-3 bg-[#050508]/80 border-b border-white/[0.06] backdrop-blur-xl">
          <button
            onClick={() => goView("main")}
            aria-label="Back to settings"
            className="w-8 h-8 -ml-1 rounded-full bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-white/60 hover:text-white hover:bg-white/[0.08] active:scale-[0.96] transition-all"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h2 className="text-[15px] font-semibold text-white">
            Your activity
          </h2>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">
          <ActivityView
            layout="embedded"
            onChat={(owner) => onOpenChat?.(owner)}
            onViewOrder={(id) => {
              setDeepOrderId(id);
              setDeepBookingId(null);
              setView("orders");
            }}
            onViewBooking={(id) => {
              setDeepBookingId(id);
              setDeepOrderId(null);
              setView("bookings");
            }}
          />
        </div>
      </div>
    );
  }

  if (view === "notifications-list") {
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <div className="flex items-center gap-3 px-4 py-3 bg-[#050508]/80 border-b border-white/[0.06] backdrop-blur-xl">
          <button
            onClick={() => goView("main")}
            aria-label="Back to settings"
            className="w-8 h-8 -ml-1 rounded-full bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-white/60 hover:text-white hover:bg-white/[0.08] active:scale-[0.96] transition-all"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h2 className="text-[15px] font-semibold text-white">
            Notifications
          </h2>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">
          <NotificationsView
            layout="embedded"
            onViewOrder={(id) => {
              setDeepOrderId(id);
              setDeepBookingId(null);
              setView("orders");
            }}
            onViewBooking={(id) => {
              setDeepBookingId(id);
              setDeepOrderId(null);
              setView("bookings");
            }}
          />
        </div>
      </div>
    );
  }

  if (view === "starred") {
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <SettingsHeader
          title="Starred Messages"
          onBack={() => setView("main")}
        />
        <div className="flex-1 min-h-0 overflow-y-auto">
          {msg && (
            <div className="px-4 py-2 bg-green-600/20 text-green-400 text-xs text-center">
              {msg}
            </div>
          )}
          {starredMessages.length === 0 && !loadingStarred ? (
            <p className="text-gray-500 text-xs text-center mt-8">
              No starred messages
            </p>
          ) : (
            starredMessages.map((m: any) => (
              <div
                key={m.id}
                className="px-4 py-3 border-b border-gray-800/50 hover:bg-gray-800/30 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <svg
                        className="w-3 h-3 text-yellow-400 flex-shrink-0"
                        fill="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                      </svg>
                      <span className="text-xs text-gray-400">
                        {m.sender?.username || "Unknown"}
                      </span>
                    </div>
                    <p className="text-sm text-gray-200 truncate">
                      {m.text || "Media"}
                    </p>
                    <p className="text-[10px] text-gray-500 mt-1">
                      {new Date(m.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <button
                    onClick={() => handleUnstar(m.id)}
                    className="p-1 text-yellow-400 hover:text-yellow-300 transition-colors flex-shrink-0"
                    title="Unstar"
                  >
                    <svg
                      className="w-4 h-4"
                      fill="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                    </svg>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  if (view === "appearance") {
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <SettingsHeader title="Appearance" onBack={() => setView("main")} />
        <div className="flex-1 min-h-0 overflow-y-auto">
          {msg && (
            <div className="px-4 py-2 bg-green-600/20 text-green-400 text-xs text-center">
              {msg}
            </div>
          )}

          <div className="px-3 py-2 text-xs text-gray-500 font-medium uppercase tracking-wide">
            Chat Theme
          </div>
          <div className="px-4 py-3 border-b border-gray-800/50">
            <p className="text-gray-400 text-xs mb-3">
              Choose a color for your chat backgrounds and accents
            </p>
            <BrandColorPicker accentColor={accentColor} setAccentColor={setAccentColor} showMsg={showMsg} />
            <div className="grid grid-cols-5 gap-3">
              {[
                { name: "Green", color: "#059669" },
                { name: "Blue", color: "#2f7bff" },
                { name: "Purple", color: "#9333ea" },
                { name: "Red", color: "#dc2626" },
                { name: "Orange", color: "#ea580c" },
                { name: "Pink", color: "#db2777" },
                { name: "Teal", color: "#0d9488" },
                { name: "Indigo", color: "#4f46e5" },
                { name: "Yellow", color: "#ca8a04" },
                { name: "Gray", color: "#6b7280" },
              ].map((c) => (
                <button
                  key={c.name}
                  onClick={() => {
                    setAccentColor(c.color);
                    showMsg(`Accent: ${c.name}`);
                  }}
                  className="flex flex-col items-center gap-1.5"
                >
                  <div
                    className={`w-10 h-10 rounded-full transition-all ${accentColor === c.color ? "ring-2 ring-white ring-offset-2 ring-offset-gray-950" : ""}`}
                    style={{ backgroundColor: c.color }}
                  />
                  <span className="text-[10px] text-gray-400">{c.name}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="px-3 py-2 text-xs text-gray-500 font-medium uppercase tracking-wide">
            App Icon
          </div>
          <button className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-800/50 transition-colors border-b border-gray-800/50">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-green-600 flex items-center justify-center overflow-hidden">
                <img
                  src="/logo.png"
                  alt="App icon"
                  className="w-full h-full object-cover"
                />
              </div>
              <div>
                <span className="text-white text-sm">Change App Icon</span>
                <p className="text-gray-500 text-xs mt-0.5">Default</p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-gray-500" />
          </button>

          <div className="px-3 py-2 text-xs text-gray-500 font-medium uppercase tracking-wide">
            App Theme
          </div>
          <div className="px-4 py-3 border-b border-gray-800/50">
            <div className="flex gap-2">
              <button
                onClick={() => handleThemeChange("dark")}
                className={`flex-1 py-2.5 rounded-lg text-sm font-medium transition-colors ${theme === "dark" ? "bg-green-600 text-white" : "bg-gray-800 text-gray-400 hover:bg-gray-700"}`}
              >
                Dark
              </button>
              <button
                onClick={() => handleThemeChange("light")}
                className={`flex-1 py-2.5 rounded-lg text-sm font-medium transition-colors ${theme === "light" ? "bg-green-600 text-white" : "bg-gray-800 text-gray-400 hover:bg-gray-700"}`}
              >
                Light
              </button>
            </div>
          </div>

          <button
            onClick={() => setView("language")}
            className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-800/50 transition-colors border-b border-gray-800/50"
          >
            <div>
              <p className="text-white text-sm text-left">{t("App Language")}</p>
              <p className="text-gray-500 text-xs mt-0.5">
                {languages.find((l) => l.code === selectedLang)?.label || "English"}
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-gray-500" />
          </button>
        </div>
      </div>
    );
  }

  if (view === "help") {
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <SettingsHeader
          title="Help & Feedback"
          onBack={() => setView("main")}
        />
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {msg && (
            <div className="px-4 py-2 bg-green-600/20 text-green-400 text-xs text-center">
              {msg}
            </div>
          )}
          <div className="bg-gray-800/50 rounded-xl p-4 space-y-3">
            <p className="text-white text-sm font-medium">FAQ</p>
            <p className="text-gray-400 text-xs">
              Visit our help center at{" "}
              <span className="text-green-400">help.flopram.com</span>
            </p>
          </div>
          <div className="bg-gray-800/50 rounded-xl p-4 space-y-3">
            <p className="text-white text-sm font-medium">Report a Problem</p>
            <textarea
              placeholder="Describe your issue..."
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
              className="w-full px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 text-sm focus:outline-none focus:border-green-500 resize-none"
              rows={4}
            />
            <button
              onClick={async () => {
                if (!feedbackText.trim()) return;
                try {
                  await launchApi.sendFeedback(feedbackText.trim());
                  setFeedbackText("");
                  showMsg("Report submitted");
                } catch (err: any) {
                  showMsg(err.message);
                }
              }}
              className="w-full py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-500"
            >
              Submit
            </button>
          </div>
          <div className="bg-gray-800/50 rounded-xl p-4">
            <p className="text-white text-sm font-medium">Contact Us</p>
            <p className="text-gray-400 text-xs mt-1">
              Email: support@flopram.com
            </p>
          </div>
          <button
            onClick={() => setView("invite")}
            className="w-full p-4 rounded-xl bg-gray-800/50 hover:bg-gray-800 transition-colors flex items-center justify-between text-left"
          >
            <div>
              <p className="text-white text-sm font-medium">Invite a friend</p>
              <p className="text-gray-400 text-xs mt-0.5">Share your invite link</p>
            </div>
            <ChevronRight className="w-4 h-4 text-gray-500" />
          </button>
          <button
            onClick={() => setView("advanced")}
            className="w-full p-4 rounded-xl bg-gray-800/50 hover:bg-gray-800 transition-colors flex items-center justify-between text-left"
          >
            <div>
              <p className="text-white text-sm font-medium">Advanced & diagnostics</p>
              <p className="text-gray-400 text-xs mt-0.5">Labs, connection self-test</p>
            </div>
            <ChevronRight className="w-4 h-4 text-gray-500" />
          </button>
        </div>
      </div>
    );
  }

  if (view === "language") {
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <SettingsHeader
          title={t("App Language")}
          onBack={() => setView("main")}
        />
        <div className="flex-1 min-h-0 overflow-y-auto">
          {msg && (
            <div className="px-4 py-2 bg-green-600/20 text-green-400 text-xs text-center">
              {msg}
            </div>
          )}
          <div className="p-3 space-y-1">
            {languages.map((l) => (
              <button
                key={l.code}
                onClick={() => {
                  setSelectedLang(l.code);
                  localStorage.setItem("lang", l.code);
                  showMsg(`Language: ${l.label}`);
                }}
                className={`w-full px-4 py-3 rounded-lg text-left flex items-center justify-between transition-colors ${selectedLang === l.code ? "bg-green-600/20 text-green-400" : "text-white hover:bg-gray-800/50"}`}
              >
                <span className="text-sm">{l.label}</span>
                {selectedLang === l.code && (
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (view === "invite") {
    const inviteLink = `${typeof window !== "undefined" ? window.location.origin : "https://flopram.vercel.app"}/invite/${inviteCode}`;
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <SettingsHeader
          title="Invite a Friend"
          onBack={() => setView("main")}
        />
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {msg && (
            <div className="px-4 py-2 bg-green-600/20 text-green-400 text-xs text-center">
              {msg}
            </div>
          )}
          <div className="bg-gray-800/50 rounded-xl p-4 text-center">
            <svg
              className="w-16 h-16 text-green-500 mx-auto mb-3"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1}
                d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z"
              />
            </svg>
            <p className="text-white text-sm font-medium">
              Share Flopram with friends
            </p>
            <p className="text-gray-400 text-xs mt-1">
              Send them your invite link to get started
            </p>
          </div>
          <div className="bg-gray-800/50 rounded-xl p-3">
            <p className="text-gray-500 text-xs mb-2">Your invite link</p>
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={inviteLink}
                className="flex-1 px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 text-sm"
              />
              <button
                onClick={() => {
                  navigator.clipboard.writeText(inviteLink);
                  showMsg("Link copied");
                }}
                className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-500"
              >
                Copy
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => {
                if (typeof navigator.share === "function") {
                  navigator
                    .share({
                      title: "Flopram",
                      text: "Join me on Flopram!",
                      url: inviteLink,
                    })
                    .catch(() => {});
                } else {
                  navigator.clipboard.writeText(inviteLink);
                  showMsg("Link copied");
                }
              }}
              className="py-3 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-500 transition-colors"
            >
              Share Link
            </button>
            <button
              onClick={() => {
                navigator.clipboard.writeText(inviteLink);
                showMsg("Link copied");
              }}
              className="py-3 bg-gray-700 text-white rounded-lg text-sm font-medium hover:bg-gray-600 transition-colors"
            >
              Copy Link
            </button>
          </div>
          {inviteCode !== "loading..." && inviteCode !== "error" && (
            <div className="bg-gray-800/30 rounded-xl p-3">
              <p className="text-gray-500 text-xs mb-2">
                Or enter a friend's invite code
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Enter invite code"
                  id="redeem-code-input"
                  className="flex-1 px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 text-sm focus:outline-none focus:border-green-500"
                />
                <button
                  onClick={async () => {
                    const code = (
                      document.querySelector<HTMLInputElement>(
                        "#redeem-code-input",
                      )?.value || ""
                    )
                      .trim()
                      .toUpperCase();
                    if (!code) return;
                    try {
                      const result = await launchApi.redeemInvite(code);
                      showMsg(
                        result.alreadyExisted
                          ? "Already connected"
                          : "Connected! Start chatting",
                      );
                    } catch (err: any) {
                      showMsg(err.message);
                    }
                  }}
                  className="px-4 py-2 bg-purple-600 text-white rounded-lg text-sm font-medium hover:bg-purple-500"
                >
                  Redeem
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full min-h-0 bg-[#04060d] border-r border-white/[0.06] flex flex-col relative overflow-hidden">
      <div className="absolute inset-0 pointer-events-none">
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(100% 40% at 50% -5%, rgba(47,123,255,0.1), transparent 60%), linear-gradient(180deg, #070b16 0%, #04060d 60%, #020409 100%)",
          }}
        />
      </div>
      <div className="relative px-3 sm:px-5 pt-2 md:pt-5 pb-2 md:pb-3 flex-shrink-0">
        <p className="hidden md:block text-[10px] font-bold tracking-[0.28em] text-cyan-300/80">FLOPRAM</p>
        <h2 className="hidden md:block text-[22px] font-bold tracking-tight text-white leading-tight mt-1">
          Settings
        </h2>
        <p className="hidden md:block text-[13px] text-white/45 mt-0.5">Make Flopram yours.</p>
        <div className="relative mt-0 md:mt-3">
          <svg className="w-4 h-4 text-white/30 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
          <input
            type="text"
            value={settingsSearch}
            onChange={(e) => setSettingsSearch(e.target.value)}
            placeholder="Search settings…"
            className="w-full pl-10 pr-4 py-2.5 rounded-full bg-white/[0.05] border border-white/[0.08] text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-300/40 focus:bg-white/[0.07]"
          />
        </div>
      </div>

      {msg && (
        <div className="relative mx-4 mb-2 px-3 py-2 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs text-center flex-shrink-0">
          {msg}
        </div>
      )}

      <div className="relative flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 pb-8">
        <p className="text-[11px] font-bold tracking-[0.16em] text-white/30 pt-5 pb-2.5">SECTIONS</p>
        <div className="overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.025]">
          {(
            [
              { id: "account", title: "Account", body: "Profile, name, phone", Icon: UserIcon, color: "text-sky-300", action: () => setView("account") },
              { id: "privacy", title: "Privacy & Security", body: "Visibility and locks", Icon: Shield, color: "text-violet-300", action: () => setView("privacy") },
              { id: "notifications", title: "Notifications", body: "Banners and sounds", Icon: Bell, color: "text-amber-300", action: () => setView("notifications") },
              { id: "appearance", title: "Appearance", body: "Theme and style", Icon: Palette, color: "text-pink-300", action: () => setView("appearance") },
              { id: "storage", title: "Data & Storage", body: "Usage and space", Icon: Database, color: "text-cyan-300", action: () => setView("storage") },
              { id: "calls", title: "Calls", body: "Ringtone and IP", Icon: Phone, color: "text-emerald-300", action: () => setView("calls") },
              { id: "ai", title: "AI", body: "Smart replies, translate", Icon: Sparkles, color: "text-sky-300", action: () => setView("ai") },
              { id: "payments", title: "Payments", body: "Balance and history", Icon: CreditCard, color: "text-yellow-300", action: () => { setView("payments"); loadPayments(); } },
              { id: "help", title: "Help & Support", body: "Help and feedback", Icon: HelpCircle, color: "text-slate-300", action: () => setView("help") },
            ] as const
          )
            .filter((s) => {
              const q = settingsSearch.trim().toLowerCase();
              return !q || s.title.toLowerCase().includes(q) || s.body.toLowerCase().includes(q);
            })
            .map(({ id, title, body, Icon, color, action }) => (
              <button
                key={id}
                onClick={action}
                className="flex min-h-[62px] w-full items-center gap-3 border-b border-white/[0.07] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.04] active:bg-white/[0.07] last:border-b-0 animate-rise"
              >
                <Icon className={`h-5 w-5 flex-shrink-0 ${color || "text-sky-300"}`} strokeWidth={1.8} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-medium leading-tight text-white">{title}</span>
                  <span className="mt-0.5 block truncate text-[11px] leading-snug text-white/40">{body}</span>
                </span>
                <ChevronRight className="h-4 w-4 flex-shrink-0 text-white/35" />
              </button>
            ))}
        </div>
        {settingsSearch.trim() && (
          <p className="text-center text-white/30 text-xs pt-4">No sections match “{settingsSearch.trim()}”.</p>
        )}

        <div className="pt-5">
          <button
            onClick={logout}
            className="w-full py-3 rounded-full bg-red-500/[0.08] border border-red-500/20 text-red-300 text-sm font-medium hover:bg-red-500/[0.14] transition-colors"
          >
            {t("Log out")}
          </button>
          <p className="text-center text-white/25 text-[11px] font-mono mt-3">
            Flopram v{packageJson.version}
          </p>
        </div>
      </div>
    </div>
  );
}
