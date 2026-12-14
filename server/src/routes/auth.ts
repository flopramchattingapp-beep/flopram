import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import crypto from "crypto";
import { generateToken, authenticate, AuthRequest } from "../middleware/auth";
import { getUploadedFileUrl, upload } from "../middleware/upload";
import { authLimiter } from "../middleware/rateLimit";
import { throttlePin, clearPinAttempts } from "../middleware/bruteForce";
import { emitToUser } from "../sockets";

const router = Router();
const prisma = new PrismaClient();

async function notifySecurityAlert(userId: string, message: string, device: string) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { securityNotifications: true },
    });
    if (!user?.securityNotifications) return;
    emitToUser(userId, "security-alert", { message, device, at: new Date().toISOString() });
  } catch {}
}

async function upsertDeviceSession(userId: string, req: AuthRequest) {
  const device = req.headers["x-device-type"] === "mobile" ? "mobile" : "web";
  const browser = (req.headers["user-agent"] || "Flopram Web").toString();
  await prisma.deviceSession.upsert({
    where: { id: `${userId}:${device}` },
    create: {
      id: `${userId}:${device}`,
      userId,
      device,
      browser,
      lastActive: new Date(),
    },
    update: {
      browser,
      lastActive: new Date(),
    },
  }).catch(() => {});
}

const registerSchema = z.object({
  username: z.string().min(3).max(30),
  email: z.string().email(),
  password: z.string().min(6),
  phone: z.string().optional(),
  country: z.string().max(80).optional(),
  dateOfBirth: z.string().datetime().optional(),
});

const inviteCreateSchema = z.object({
  expiresAt: z.string().datetime().optional(),
  maxUses: z.number().int().positive().optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
});

router.post("/register", authLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const { username, email, password, phone, country, dateOfBirth } = registerSchema.parse(req.body);

    const existing = await prisma.user.findFirst({
      where: { OR: [{ email }, { username }] },
    });
    if (existing) {
      return res.status(400).json({
        error: existing.email === email ? "Email already in use" : "Username already taken",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const referralCode = Math.random().toString(36).substring(2, 10).toUpperCase();
    const user = await prisma.user.create({
      data: { username, email, password: hashedPassword, referralCode, phone: phone || null, localeCountry: country || null, dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null },
      select: { id: true, username: true, email: true, avatar: true, referralCode: true, localeCountry: true, dateOfBirth: true },
    });

    // Auto-create personal channel
    const personalChannel = await prisma.channel.create({
      data: {
        name: `${username}'s Channel`,
        description: `Personal channel of ${username}`,
        creatorId: user.id,
        isPersonal: true,
        followers: { create: { userId: user.id } },
      },
    });

    const token = generateToken(user.id);
    await upsertDeviceSession(user.id, req as AuthRequest);
    return res.status(201).json({ user: { ...user, referralCode }, token, personalChannel });
  } catch (err: any) {
    console.error("Register error:", err?.message || err, err?.stack?.substring(0, 500));
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: err.errors[0].message });
    }
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/login", authLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const { email, password } = loginSchema.parse(req.body);
    console.log("Login attempt for:", email);

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return res.status(400).json({ error: "Invalid credentials" });
    }

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      return res.status(400).json({ error: "Invalid credentials" });
    }

    if (user.isBanned) {
      return res.status(403).json({ error: user.banReason || "Account has been suspended" });
    }

    const device = req.headers["x-device-type"] === "mobile" ? "mobile" : "web";
    await notifySecurityAlert(user.id, "New sign-in detected on " + device, device);

    if (user.twoFactorEnabled) {
      return res.json({
        requiresTwoFactor: true,
        userId: user.id,
        email: user.email,
      });
    }

    const token = generateToken(user.id);
    await upsertDeviceSession(user.id, req as AuthRequest);
    return res.json({
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        avatar: user.avatar,
        phone: user.phone,
        twoFactorEnabled: user.twoFactorEnabled,
        recoveryEmail: user.recoveryEmail,
        securityNotifications: user.securityNotifications,
        isAdmin: user.isAdmin,
        isVerified: user.isVerified,
        isBanned: user.isBanned,
      },
      token,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: err.errors[0].message });
    }
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/me", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: {
        id: true, username: true, email: true, avatar: true, phone: true,
        localeCountry: true, dateOfBirth: true,
        online: true, lastSeen: true, twoFactorEnabled: true, recoveryEmail: true,
        showReadReceipts: true, theme: true, securityNotifications: true,
        lastSeenVisibility: true, profilePicVisibility: true, aboutVisibility: true,
        statusVisibility: true, defaultDisappearingDuration: true, groupsVisibility: true,
        blockedUsers: true, appLockEnabled: true,
        protectIpInCalls: true, linkPreviewsDisabled: true,
        customStatus: true, nicknames: true, xp: true, streak: true,
        isAdmin: true, isVerified: true, isBanned: true, banReason: true,
        createdAt: true,
      },
    });
    if (!user) return res.status(404).json({ error: "User not found" });
    await upsertDeviceSession(req.userId!, req as AuthRequest);
    return res.json(user);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/avatar", authenticate, upload.single("avatar"), async (req: AuthRequest, res: Response) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });

    const avatarUrl = getUploadedFileUrl(req.file);
    const user = await prisma.user.update({
      where: { id: req.userId },
      data: { avatar: avatarUrl },
      select: { id: true, username: true, email: true, avatar: true },
    });

    return res.json(user);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/profile", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const {
      username, phone, showReadReceipts, theme,
      lastSeenVisibility, profilePicVisibility, aboutVisibility, statusVisibility,
      defaultDisappearingDuration, groupsVisibility, blockedUsers,
      protectIpInCalls, linkPreviewsDisabled, customStatus, nicknames,
    } = req.body;
    const data: any = {};
    if (username) data.username = username;
    if (phone !== undefined) data.phone = phone;
    if (showReadReceipts !== undefined) data.showReadReceipts = showReadReceipts;
    if (theme !== undefined) data.theme = theme;
    if (lastSeenVisibility !== undefined) data.lastSeenVisibility = lastSeenVisibility;
    if (profilePicVisibility !== undefined) data.profilePicVisibility = profilePicVisibility;
    if (aboutVisibility !== undefined) data.aboutVisibility = aboutVisibility;
    if (statusVisibility !== undefined) data.statusVisibility = statusVisibility;
    if (defaultDisappearingDuration !== undefined) data.defaultDisappearingDuration = defaultDisappearingDuration;
    if (groupsVisibility !== undefined) data.groupsVisibility = groupsVisibility;
    if (blockedUsers !== undefined) data.blockedUsers = typeof blockedUsers === "string" ? blockedUsers : JSON.stringify(blockedUsers);
    if (customStatus !== undefined) data.customStatus = typeof customStatus === "string" ? customStatus.slice(0, 100) : null;
    if (nicknames !== undefined) data.nicknames = typeof nicknames === "string" ? nicknames : JSON.stringify(nicknames);
    if (protectIpInCalls !== undefined) data.protectIpInCalls = protectIpInCalls;
    if (linkPreviewsDisabled !== undefined) data.linkPreviewsDisabled = linkPreviewsDisabled;

    const user = await prisma.user.update({
      where: { id: req.userId },
      data,
      select: {
        id: true, username: true, email: true, avatar: true, phone: true,
        showReadReceipts: true, theme: true, securityNotifications: true,
        lastSeenVisibility: true, profilePicVisibility: true, aboutVisibility: true,
        statusVisibility: true, defaultDisappearingDuration: true, groupsVisibility: true,
        blockedUsers: true, appLockEnabled: true,
        protectIpInCalls: true, linkPreviewsDisabled: true,
        isAdmin: true, isVerified: true, isBanned: true, banReason: true,
      },
    });

    return res.json(user);
  } catch (err: any) {
    if (err?.code === "P2002") {
      return res.status(400).json({ error: "Username already taken" });
    }
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/security/notifications", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { enabled } = req.body;
    await prisma.user.update({
      where: { id: req.userId! },
      data: { securityNotifications: !!enabled },
    });
    return res.json({ securityNotifications: !!enabled });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/security/two-factor/verify", authLimiter, throttlePin((req) => `2fa:${String(req.body?.userId || "unknown")}`), async (req: AuthRequest, res: Response) => {
  try {
    const { userId, pin } = req.body;
    if (!userId || !pin) {
      return res.status(400).json({ error: "User ID and PIN required" });
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.twoFactorEnabled || !user.pin) {
      return res.status(400).json({ error: "Two-step verification not enabled" });
    }

    const valid = await bcrypt.compare(pin, user.pin);
    if (!valid) return res.status(401).json({ error: "Invalid PIN" });
    clearPinAttempts(`2fa:${userId}`);

    const device = req.headers["x-device-type"] === "mobile" ? "mobile" : "web";
    await notifySecurityAlert(user.id, "New sign-in detected on " + device, device);

    const token = generateToken(user.id);
    await upsertDeviceSession(user.id, req as AuthRequest);
    return res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        avatar: user.avatar,
        phone: user.phone,
        twoFactorEnabled: user.twoFactorEnabled,
        recoveryEmail: user.recoveryEmail,
        securityNotifications: user.securityNotifications,
        isAdmin: user.isAdmin,
        isVerified: user.isVerified,
        isBanned: user.isBanned,
      },
    });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/security/two-factor", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { enabled, pin, recoveryEmail } = req.body;
    const data: any = { twoFactorEnabled: !!enabled };

    if (enabled && pin) {
      const hashedPin = await bcrypt.hash(pin, 10);
      data.pin = hashedPin;
    }
    if (!enabled) {
      data.pin = null;
      data.recoveryEmail = null;
    }
    if (recoveryEmail) data.recoveryEmail = recoveryEmail;

    await prisma.user.update({ where: { id: req.userId }, data });
    return res.json({ twoFactorEnabled: !!enabled });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/security/change-number", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { phone } = req.body;
    if (!phone) return res.status(400).json({ error: "Phone number required" });

    const user = await prisma.user.update({
      where: { id: req.userId },
      data: { phone },
      select: { id: true, username: true, email: true, avatar: true, phone: true },
    });

    return res.json(user);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/security/request-info", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: {
        id: true, username: true, email: true, avatar: true, phone: true,
        twoFactorEnabled: true, recoveryEmail: true, createdAt: true, updatedAt: true,
      },
    });

    const chatCount = await prisma.chatMember.count({ where: { userId: req.userId } });
    const messageCount = await prisma.message.count({ where: { senderId: req.userId } });

    const report = {
      ...user,
      stats: {
        groupsJoined: chatCount,
        messagesSent: messageCount,
      },
      exportedAt: new Date().toISOString(),
    };

    return res.json(report);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.delete("/account", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;

    await prisma.message.deleteMany({ where: { senderId: userId } });
    await prisma.chatMember.deleteMany({ where: { userId } });
    await prisma.status.deleteMany({ where: { userId } });
    await prisma.statusView.deleteMany({ where: { userId } });
    await prisma.groupStatus.deleteMany({ where: { userId } });
    await prisma.groupStatusPermission.deleteMany({ where: { userId } });
    await prisma.user.delete({ where: { id: userId } });

    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/app-lock", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { enabled, pin } = req.body;
    if (enabled && !pin) return res.status(400).json({ error: "PIN required" });

    const data: any = { appLockEnabled: !!enabled };
    if (enabled) {
      const hashedPin = await bcrypt.hash(pin, 10);
      data.appLockPin = hashedPin;
    } else {
      data.appLockPin = null;
    }

    await prisma.user.update({ where: { id: req.userId }, data });
    return res.json({ appLockEnabled: !!enabled });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/app-lock/verify", authLimiter, throttlePin((req) => `applock:${String(req.body?.email || "unknown").toLowerCase()}`), async (req: AuthRequest, res: Response) => {
  try {
    const { email, pin } = req.body;
    if (!email || !pin) return res.status(400).json({ error: "Email and PIN required" });

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.appLockEnabled || !user.appLockPin) {
      return res.status(400).json({ error: "App lock not enabled" });
    }

    const valid = await bcrypt.compare(pin, user.appLockPin);
    if (!valid) return res.status(401).json({ error: "Invalid PIN" });
    clearPinAttempts(`applock:${String(email).toLowerCase()}`);

    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/devices", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: { id: true, username: true, email: true },
    });
    if (!user) return res.status(404).json({ error: "User not found" });

    const sessions = await prisma.deviceSession.findMany({
      where: { userId: req.userId! },
      orderBy: { lastActive: "desc" },
      select: {
        id: true,
        device: true,
        browser: true,
        lastActive: true,
        createdAt: true,
      },
    });

    const requestedDevice = req.headers["x-device-type"] === "mobile" ? "mobile" : "web";
    const currentDeviceSessionId = req.deviceId || `${req.userId}:${requestedDevice}`;
    const payload = sessions.map((session) => ({
      id: session.id,
      name: session.device === "mobile" ? "Mobile device" : session.browser ? `${session.browser}` : "Web device",
      type: session.device,
      userAgent: session.browser || "Flopram Web",
      lastSeenAt: session.lastActive,
      createdAt: session.createdAt,
      isCurrent: session.id === currentDeviceSessionId,
    }));

    if (payload.length === 0) {
      payload.push({
        id: currentDeviceSessionId,
        name: requestedDevice === "mobile" ? "This mobile device" : "This web browser",
        type: requestedDevice,
        userAgent: (req.headers["user-agent"] || (requestedDevice === "mobile" ? "Flopram Android" : "Flopram Web")).toString(),
        lastSeenAt: new Date(),
        createdAt: new Date(),
        isCurrent: true,
      });
    }

    return res.json(payload);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.delete("/devices/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const deviceId = req.params.id as string;
    const currentDevice = req.deviceId || `${req.userId}:${req.headers["x-device-type"] === "mobile" ? "mobile" : "web"}`;
    if (deviceId === currentDevice) {
      return res.status(400).json({ error: "You cannot revoke the device session currently in use. Sign out on that device instead." });
    }
    const session = await prisma.deviceSession.findFirst({
      where: { id: deviceId, userId: req.userId! },
    });
    if (!session) return res.status(404).json({ error: "Device session not found" });

    await prisma.deviceSession.delete({ where: { id: deviceId } });
    return res.json({ success: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/contacts", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const phones = Array.isArray(req.body?.phones) ? req.body.phones : [];
    const emails = Array.isArray(req.body?.emails) ? req.body.emails : [];
    if (phones.length === 0 && emails.length === 0) {
      return res.status(400).json({ error: "At least one phone number or email address is required." });
    }
    // Bound contact-discovery enumeration across both address-book fields.
    if (phones.length > 1000 || emails.length > 1000 || phones.length + emails.length > 1500) {
      return res.status(400).json({ error: "Contact sync is limited to 1,000 phones and 1,000 emails (1,500 combined)." });
    }
    const cleanedPhones = phones
      .filter((p: unknown): p is string => typeof p === "string")
      .map((p: string) => p.replace(/[^0-9+]/g, ""))
      .filter(Boolean);
    const cleanedEmails = emails
      .filter((email: unknown): email is string => typeof email === "string")
      .map((email: string) => email.trim().toLowerCase())
      .filter((email: string) => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
    const matchers: any[] = [];
    if (cleanedPhones.length) matchers.push({ phone: { in: cleanedPhones } });
    if (cleanedEmails.length) matchers.push({ email: { in: cleanedEmails } });
    if (!matchers.length) return res.json([]);
    const users = await prisma.user.findMany({
      where: { OR: matchers, isAdmin: false, isBanned: false, id: { not: req.userId! } },
      select: { id: true, username: true, avatar: true, phone: true },
      take: 1000,
    });
    return res.json(users);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/invites", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const chat = await prisma.chat.create({
      data: { isGroup: true, name: "New Group", createdBy: req.userId! },
    });
    await prisma.chatMember.create({
      data: { chatId: chat.id, userId: req.userId!, role: "admin" },
    });
    return res.json({ chatId: chat.id, inviteCode: chat.inviteCode, name: chat.name });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

router.post("/invites/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { expiresAt, maxUses } = inviteCreateSchema.parse(req.body);
    const chat = await prisma.chat.findUnique({ where: { id: req.params.chatId } });
    if (!chat) return res.status(404).json({ error: "Chat not found" });
    if (!chat.isGroup) return res.status(400).json({ error: "Invites only for groups" });
    
    const member = await prisma.chatMember.findFirst({ where: { chatId: chat.id, userId: req.userId! } });
    if (!member || member.role !== "admin") {
      return res.status(403).json({ error: "Only admins can create invites" });
    }

    const newCode = Math.random().toString(36).substring(2, 10).toUpperCase();
    await prisma.chat.update({
      where: { id: chat.id },
      data: {
        inviteCode: newCode,
        inviteCodeExpiresAt: expiresAt ? new Date(expiresAt) : null,
        inviteMaxUses: maxUses || 0,
      },
    });
    return res.json({ inviteCode: newCode, expiresAt: expiresAt || null, maxUses: maxUses || 0 });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

router.post("/invites/:code/join", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const inviteCode = req.params.code as string;
    const chat = await prisma.chat.findUnique({ where: { inviteCode } });
    if (!chat) return res.status(404).json({ error: "Invite not found" });
    const exists = await prisma.chatMember.findUnique({ where: { userId_chatId: { userId: req.userId!, chatId: chat.id } } });
    if (exists) return res.status(400).json({ error: "Already a member" });
    await prisma.chatMember.create({ data: { chatId: chat.id, userId: req.userId! } });
    return res.json({ chatId: chat.id, name: chat.name || "Group" });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

// ─── Social OAuth (activates when env keys are set) ───

const OAUTH_PROVIDERS: Record<string, { authUrl: string; tokenUrl: string; clientIdEnv: string; clientSecretEnv: string; scope: string }> = {
  google: {
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    clientIdEnv: "GOOGLE_CLIENT_ID",
    clientSecretEnv: "GOOGLE_CLIENT_SECRET",
    scope: "openid email profile",
  },
  github: {
    authUrl: "https://github.com/login/oauth/authorize",
    tokenUrl: "https://github.com/login/oauth/access_token",
    clientIdEnv: "GITHUB_CLIENT_ID",
    clientSecretEnv: "GITHUB_CLIENT_SECRET",
    scope: "read:user user:email",
  },
  discord: {
    authUrl: "https://discord.com/api/oauth2/authorize",
    tokenUrl: "https://discord.com/api/oauth2/token",
    clientIdEnv: "DISCORD_CLIENT_ID",
    clientSecretEnv: "DISCORD_CLIENT_SECRET",
    scope: "identify email",
  },
};

function siteOrigin(req: any): string {
  if (process.env.OAUTH_REDIRECT_BASE) return process.env.OAUTH_REDIRECT_BASE.replace(/\/$/, "");
  const fwdHostRaw = req.headers["x-forwarded-host"];
  const fwdHost = Array.isArray(fwdHostRaw) ? fwdHostRaw[0] : fwdHostRaw;
  const fwdProtoRaw = req.headers["x-forwarded-proto"];
  const fwdProto = Array.isArray(fwdProtoRaw) ? fwdProtoRaw[0] : fwdProtoRaw;
  if (fwdHost && fwdProto) return `${fwdProto}://${fwdHost}`;
  const host = String(req.headers.host || "");
  if (/^localhost|^127\.0\.0\.1|^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(host)) return `http://${host}`;
  return `https://${host}`;
}

function oauthRedirectUri(req: any, provider: string): string {
  return `${siteOrigin(req)}/api/auth/oauth/${provider}/callback`;
}

router.get("/oauth/:provider", async (req: Request, res: Response) => {
  try {
    const provider = String(req.params.provider).toLowerCase();
    const cfg = OAUTH_PROVIDERS[provider];
    if (!cfg) return res.status(404).json({ error: "Unknown provider" });
    const clientId = process.env[cfg.clientIdEnv];
    const clientSecret = process.env[cfg.clientSecretEnv];
    if (!clientId || !clientSecret) {
      return res.json({
        configured: false,
        hint: `Add ${cfg.clientIdEnv} and ${cfg.clientSecretEnv} to server/.env, then restart.`,
      });
    }
    const redirectUri = oauthRedirectUri(req, provider);
    const url = new URL(cfg.authUrl);
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", cfg.scope);
    if (provider === "google") { url.searchParams.set("prompt", "select_account"); }
    return res.json({ configured: true, authUrl: url.toString() });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

async function findOrCreateOAuthUser(email: string, usernameBase: string, avatar?: string | null, provider?: string) {
  let user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    let username = (usernameBase || `user${Date.now()}`).replace(/[^a-zA-Z0-9_]/g, "").slice(0, 18) || `user${Date.now()}`;
    if (await prisma.user.findUnique({ where: { username } })) username = `${username}_${Math.floor(Math.random() * 9999)}`;
    user = await prisma.user.create({
      data: {
        email,
        username,
        password: crypto.randomBytes(24).toString("hex"),
        avatar: avatar || null,
      },
    });
  }
  if (user.isBanned) throw new Error("Account banned");
  const token = generateToken(user.id);
  return { user, token };
}

router.get("/oauth/:provider/callback", async (req: Request, res: Response) => {
  try {
    const provider = String(req.params.provider).toLowerCase();
    const cfg = OAUTH_PROVIDERS[provider];
    if (!cfg) return res.status(404).send("Unknown provider");
    const clientId = process.env[cfg.clientIdEnv];
    const clientSecret = process.env[cfg.clientSecretEnv];
    if (!clientId || !clientSecret) return res.status(501).send(`${provider} login not configured`);
    const code = new URLSearchParams(String(req.url)).get("code") || (req.query.code as string);
    if (!code) return res.status(400).send("Missing code");

    const redirectUri = oauthRedirectUri(req, provider);
    const tokenRes = await fetch(cfg.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code, grant_type: "authorization_code", redirect_uri: redirectUri }),
    });
    const tokenData: any = await tokenRes.json();
    const accessToken = tokenData.access_token;
    if (!accessToken) {
      console.error(`OAuth ${provider} token exchange failed:`, JSON.stringify(tokenData), "redirect_uri used:", redirectUri);
      return res.status(400).send(`Token exchange failed: ${tokenData.error || "unknown"} (redirect_uri=${redirectUri})`);
    }

    let email = "", name = "", avatar: string | null = null;
    if (provider === "google") {
      const p: any = await (await fetch("https://www.googleapis.com/oauth2/v2/userinfo", { headers: { Authorization: `Bearer ${accessToken}` } })).json();
      email = p.email; name = p.name || p.email?.split("@")[0]; avatar = p.picture || null;
    } else if (provider === "github") {
      const headers = { Authorization: `Bearer ${accessToken}`, Accept: "application/vnd.github+json", "User-Agent": "flopram" };
      const u: any = await (await fetch("https://api.github.com/user", { headers })).json();
      const emails = (await (await fetch("https://api.github.com/user/emails", { headers })).json().catch(() => [])) as any[];
      email = emails.find((e) => e.primary)?.email || u.email || `${u.login}@users.noreply.github.com`;
      name = u.name || u.login; avatar = u.avatar_url || null;
    } else if (provider === "discord") {
      const u: any = await (await fetch("https://discord.com/api/users/@me", { headers: { Authorization: `Bearer ${accessToken}` } })).json();
      email = u.email || `${u.id}@discord.local`; name = u.global_name || u.username; avatar = u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png` : null;
    }
    if (!email) return res.status(400).send("No email returned by provider");

    const { token } = await findOrCreateOAuthUser(email, name, avatar, provider);
    const clientBase = process.env.OAUTH_CLIENT_BASE || siteOrigin(req);
    return res.redirect(`${clientBase}/login?sso_token=${token}`);
  } catch (err: any) {
    console.error("OAuth callback error:", err.message);
    return res.status(500).send("OAuth failed");
  }
});


const passwordResetRequestSchema = z.object({ email: z.string().email() });
const passwordResetCompleteSchema = z.object({
  email: z.string().email(),
  token: z.string().min(32).max(128),
  password: z.string().min(8).max(128),
});

// Always returns the same public response for known and unknown addresses.
// Configure RESEND_API_KEY and PASSWORD_RESET_FROM on the API deployment.
router.post("/password-reset/request", authLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const { email } = passwordResetRequestSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return res.json({ message: "If that address belongs to a Flopram account, reset instructions will be sent." });

    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.PASSWORD_RESET_FROM;
    if (!apiKey || !from) {
      console.error("[auth] Password reset email is not configured (RESEND_API_KEY/PASSWORD_RESET_FROM).");
      return res.status(503).json({ error: "Password reset email is temporarily unavailable. Please contact Flopram support." });
    }

    const token = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordResetTokenHash: tokenHash, passwordResetExpiresAt: expiresAt },
    });

    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [user.email],
        subject: "Reset your Flopram password",
        text: `A password reset was requested for your Flopram account. Enter this one-time code in the Flopram app: ${token}\n\nIt expires in 30 minutes. If you did not request this, ignore this email.`,
      }),
    });
    if (!emailResponse.ok) {
      await prisma.user.update({ where: { id: user.id }, data: { passwordResetTokenHash: null, passwordResetExpiresAt: null } });
      console.error("[auth] Password reset email provider rejected request:", await emailResponse.text());
      return res.status(502).json({ error: "Could not send the reset email. Please try again later." });
    }
    return res.json({ message: "If that address belongs to a Flopram account, reset instructions will be sent." });
  } catch (err: any) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors[0].message });
    console.error("[auth] Password reset request failed:", err?.message || err);
    return res.status(500).json({ error: "Could not process password reset." });
  }
});

router.post("/password-reset/confirm", authLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const { email, token, password } = passwordResetCompleteSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email } });
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    if (!user?.passwordResetTokenHash || !user.passwordResetExpiresAt ||
        user.passwordResetExpiresAt.getTime() <= Date.now() ||
        user.passwordResetTokenHash.length !== tokenHash.length ||
        !crypto.timingSafeEqual(Buffer.from(user.passwordResetTokenHash), Buffer.from(tokenHash))) {
      return res.status(400).json({ error: "The reset code is invalid or expired. Request a new one." });
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    await prisma.user.update({
      where: { id: user.id },
      data: { password: hashedPassword, passwordResetTokenHash: null, passwordResetExpiresAt: null },
    });
    return res.json({ message: "Password updated. You can now log in." });
  } catch (err: any) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors[0].message });
    console.error("[auth] Password reset confirmation failed:", err?.message || err);
    return res.status(500).json({ error: "Could not reset password." });
  }
});


const nativeBusinessProfileSchema = z.object({
  businessName: z.string().min(2).max(120),
  category: z.string().max(80).optional(),
  description: z.string().max(500).optional(),
  address: z.string().max(240).optional(),
  website: z.string().url().max(240).optional().or(z.literal("")),
});

router.put("/business-profile", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const input = nativeBusinessProfileSchema.parse(req.body);
    const profile = await prisma.businessProfile.upsert({
      where: { userId: req.userId! },
      create: {
        userId: req.userId!,
        businessName: input.businessName,
        category: input.category || null,
        description: input.description || null,
        address: input.address || null,
        website: input.website || null,
      },
      update: {
        businessName: input.businessName,
        category: input.category || null,
        description: input.description || null,
        address: input.address || null,
        website: input.website || null,
      },
      select: { id: true, businessName: true, category: true, description: true, address: true, website: true, verified: true },
    });
    return res.json(profile);
  } catch (err: any) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors[0].message });
    console.error("[auth] Native business profile save failed:", err?.message || err);
    return res.status(500).json({ error: "Could not save business profile." });
  }
});

export default router;
