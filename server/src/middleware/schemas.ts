import { z } from "zod";

export const registerSchema = z.object({
  username: z.string().min(3).max(30).regex(/^[a-zA-Z0-9_]+$/, "Username must be alphanumeric"),
  email: z.string().email(),
  password: z.string().min(6).max(100),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const updateProfileSchema = z.object({
  username: z.string().min(3).max(30).regex(/^[a-zA-Z0-9_]+$/, "Username must be alphanumeric").optional(),
  phone: z.string().optional(),
  showReadReceipts: z.boolean().optional(),
  theme: z.string().optional(),
  lastSeenVisibility: z.enum(["everyone", "contacts", "nobody"]).optional(),
  profilePicVisibility: z.enum(["everyone", "contacts", "nobody"]).optional(),
  aboutVisibility: z.enum(["everyone", "contacts", "nobody"]).optional(),
  statusVisibility: z.enum(["everyone", "contacts", "nobody"]).optional(),
  defaultDisappearingDuration: z.number().min(0).optional(),
  groupsVisibility: z.enum(["everyone", "contacts", "contacts_except"]).optional(),
  blockedUsers: z.string().optional(),
  protectIpInCalls: z.boolean().optional(),
  linkPreviewsDisabled: z.boolean().optional(),
});

export const sendMessageSchema = z.object({
  text: z.string().max(5000).optional(),
  replyToId: z.string().optional(),
  locationData: z.string().optional(),
  contactData: z.string().optional(),
});

export const createPollSchema = z.object({
  question: z.string().min(1).max(500),
  options: z.array(z.string().min(1).max(200)).min(2).max(10),
});

export const votePollSchema = z.object({
  optionIndex: z.number().min(0),
});

export const forwardSchema = z.object({
  targetChatIds: z.array(z.string()).min(1).max(10),
});
