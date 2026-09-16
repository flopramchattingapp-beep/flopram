export interface User {
  id: string;
  username: string;
  email: string;
  avatar: string | null;
  phone?: string | null;
  online: boolean;
  lastSeen?: string;
  twoFactorEnabled?: boolean;
  recoveryEmail?: string | null;
  showReadReceipts?: boolean;
  theme?: string;
  nicknames?: string | Record<string, string>;
  customStatus?: string | null;
  lastSeenVisibility?: string;
  profilePicVisibility?: string;
  aboutVisibility?: string;
  statusVisibility?: string;
  defaultDisappearingDuration?: number;
  groupsVisibility?: string;
  blockedUsers?: string;
  appLockEnabled?: boolean;
  securityNotifications?: boolean;
  protectIpInCalls?: boolean;
  linkPreviewsDisabled?: boolean;
  isAdmin?: boolean;
  isVerified?: boolean;
  isBanned?: boolean;
  banReason?: string;
  createdAt?: string;
}

export interface ChatMember extends User {
  role?: string;
  isMuted?: boolean;
}

/**
 * Public business identity (Stage 6). Exact subset returned by
 * GET /launch/businesses and GET /launch/businesses/:userId —
 * never email, phone, tokens, or internals.
 */
export interface BusinessPublic {
  userId: string;
  businessName: string | null;
  category: string | null;
  description: string | null;
  hours: string | null;
  address: string | null;
  website: string | null;
  username: string | null;
  avatar: string | null;
  isVerified: boolean;
  updatedAt: string | null;
}

/**
 * Business catalog (Stage 9). Public shapes returned by /api/catalog —
 * display-only until later stages (no cart/order/payment state).
 */
export interface CatalogCategory {
  id: string;
  name: string;
  description: string | null;
}

export interface CatalogItem {
  id: string;
  kind: "PRODUCT" | "SERVICE";
  name: string;
  description: string | null;
  price: number | null;
  currency: string | null;
  imageUrl: string | null;
  category: { id: string; name: string } | null;
  updatedAt: string | null;
  /** Management responses only; never present publicly. */
  isPublished?: boolean;
  position?: number;
}

export interface CatalogBundle {
  business: BusinessPublic;
  categories: CatalogCategory[];
  items: CatalogItem[];
}

/** Human price line or honest fallback. Never implies purchasing. */
export function formatCatalogPrice(item: Pick<CatalogItem, "price" | "currency">): string | null {
  if (typeof item.price !== "number" || !Number.isFinite(item.price)) return null;
  const amount = item.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return item.currency ? `${item.currency} ${amount}` : amount;
}

/**
 * Cart (Stage 10). Server-authoritative DTO from /api/cart — lines of
 * intent only, grouped by business for display. Totals are display-only
 * estimates; nothing here reserves, orders, or charges.
 */
export interface CartLine {
  id: string;
  catalogItemId: string;
  name: string;
  kind: "PRODUCT" | "SERVICE";
  quantity: number;
  price: number | null;
  currency: string | null;
  imageUrl: string | null;
  category: { id: string; name: string } | null;
  available: boolean;
}

export interface CartGroup {
  owner: {
    userId: string;
    businessName: string | null;
    username: string | null;
    avatar: string | null;
    isVerified: boolean;
  };
  lines: CartLine[];
  groupSubtotal: number;
}

export interface CartDto {
  id: string | null;
  itemCount: number;
  lineCount: number;
  subtotal: number;
  groups: CartGroup[];
}

/**
 * Orders (Stage 11). Snapshot-based commercial record — display only
 * until payments exist. Money is integer minor units (cents) throughout.
 */
export type OrderStatus =
  | "PENDING"
  | "CONFIRMED"
  | "PROCESSING"
  | "READY"
  | "COMPLETED"
  | "CANCELLED";

export interface OrderLine {
  id: string;
  name: string;
  kind: "PRODUCT" | "SERVICE";
  description: string | null;
  unitPriceCents: number;
  currency: string | null;
  quantity: number;
  lineTotalCents: number;
  categoryName: string | null;
}

export interface OrderParty {
  userId?: string;
  id?: string;
  businessName?: string | null;
  username: string | null;
  avatar: string | null;
  isVerified?: boolean;
}

export interface CustomerOrder {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  currency: string | null;
  subtotalCents: number;
  totalCents: number;
  customerNote: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  business: OrderParty | null;
  customer: OrderParty | null;
  items: OrderLine[];
  itemCount: number;
  /** Latest payment attempt state (safe subset) when the query includes it. */
  payment?: {
    status: string;
    updatedAt: string | null;
    completedAt: string | null;
  } | null;
}

/** Payment attempt state (Stage 12). Server-authoritative; the client
 *  never decides success — it only renders what the server reports. */
export interface PaymentAttempt {
  id: string;
  orderId: string;
  amountCents: number;
  currency: string | null;
  status: string;
  provider: string | null;
  providerReference: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  completedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

/** Minor-units display line. Never implies a charge. */
export function formatCents(cents: number, currency: string | null): string {
  const amount = (cents / 100).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return currency ? `${currency} ${amount}` : amount;
}

export interface Chat {
  id: string;
  name: string | null;
  description: string | null;
  isGroup: boolean;
  avatar: string | null;
  createdBy?: string | null;
  wallpaper?: string | null;
  inviteCode?: string | null;
  pinnedMessageId?: string | null;
  disappearingMessagesDuration?: number | null;
  onlyAdminsSend?: boolean;
  onlyAdminsEdit?: boolean;
  temporalZone?: string;
  mood?: string;
  members: ChatMember[];
  /**
   * Trusted business context (Stage 8): present only on 1:1
   * conversations whose other participant owns a BusinessProfile.
   * Resolved server-side from real ownership — never client-supplied.
   */
  business?: BusinessPublic | null;
  lastMessage: Message | null;
  pinnedMessage?: Message | null;
  unreadCount: number;
  createdAt: string;
}

export interface Message {
  id: string;
  text: string | null;
  type: "text" | "image" | "video" | "audio" | "file" | "location" | "contact" | "poll";
  fileUrl: string | null;
  fileName: string | null;
  fileSize: number | null;
  duration: number | null;
  reactions: string | null;
  locationData?: string | null;
  contactData?: string | null;
  linkPreview?: string | null;
  senderId: string;
  chatId: string;
  deletedForEveryone?: boolean;
  replyToId?: string | null;
  replyTo?: { id: string; text: string | null; sender: { id: string; username: string } } | null;
  forwardedFromId?: string | null;
  forwardedFrom?: { id: string; username: string } | null;
  sender: { id: string; username: string; avatar: string | null };
  readBy: string;
  edited?: boolean;
  mentions?: string | null;
  anchorLat?: number | null;
  anchorLng?: number | null;
  anchorRadius?: number | null;
  anchorLabel?: string | null;
  spoiler?: boolean | null;
  selfDestructAt?: string | null;
  viewOnce?: boolean;
  viewedAt?: string | null;
  viewedBy?: string | null;
  voiceDuration?: number | null;
  voiceWaveform?: string | null;
  e2eEncrypted?: boolean;
  ciphertext?: string | null;
  editHistory?: string | null;
  createdAt: string;
  _sending?: boolean;
  _failed?: boolean;
}

export interface Poll {
  id: string;
  question: string;
  options: string;
  chatId: string;
  votes: PollVote[];
  createdAt: string;
}

export interface PollVote {
  id: string;
  pollId: string;
  userId: string;
  optionIndex: number;
  user: { id: string; username: string };
}

export interface Call {
  id: string;
  type: "voice" | "video";
  status: "missed" | "answered" | "ongoing";
  duration: number | null;
  callerId: string;
  calleeId: string;
  chatId: string;
  caller: { id: string; username: string; avatar: string | null };
  callee: { id: string; username: string; avatar: string | null };
  createdAt: string;
}

export interface Status {
  id: string;
  text: string | null;
  mediaUrl: string | null;
  mediaType: string | null;
  backgroundColor: string;
  userId: string;
  user: { id: string; username: string; avatar: string | null };
  expiresAt: string;
  createdAt: string;
  viewed: boolean;
  liked?: boolean;
  _count?: { views: number; likes?: number };
}

export interface StatusGroup {
  userId: string;
  user: { id: string; username: string; avatar: string | null };
  statuses: Status[];
  allViewed: boolean;
}

export interface Community {
  id: string;
  name: string;
  description: string | null;
  avatar: string | null;
  creatorId: string;
  creator?: { id: string; username: string; avatar: string | null };
  announcementChatId?: string | null;
  announcementChat?: Chat | null;
  members: CommunityMember[];
  groups: CommunityGroup[];
  _count?: { members: number; groups: number };
  createdAt: string;
  isMember?: boolean;
  isAdmin?: boolean;
}

export interface CommunityMember {
  id: string;
  communityId: string;
  userId: string;
  role: string;
  user: { id: string; username: string; avatar: string | null; online?: boolean };
  createdAt: string;
}

export interface CommunityGroup {
  id: string;
  communityId: string;
  chatId: string;
  chat: Chat;
  createdAt: string;
}

export interface Channel {
  id: string;
  name: string;
  description: string | null;
  avatar: string | null;
  creatorId: string;
  creator: { id: string; username: string; avatar: string | null };
  isFollowing?: boolean;
  _count?: { followers: number; messages: number };
  createdAt: string;
}

export interface ChannelMessage {
  id: string;
  text: string | null;
  type: string;
  fileUrl: string | null;
  fileName: string | null;
  channelId: string;
  reactions: string | null;
  createdAt: string;
}

export interface Payment {
  id: string;
  fromUserId: string;
  toUserId: string;
  amount: number;
  currency: string;
  note: string | null;
  status: "pending" | "completed" | "failed" | "refunded";
  createdAt: string;
  fromUser: { id: string; username: string; avatar: string | null };
  toUser: { id: string; username: string; avatar: string | null };
}
