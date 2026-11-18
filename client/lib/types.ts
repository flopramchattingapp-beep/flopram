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
  /** IANA scheduling timezone (Stage 13); null means UTC. */
  timezone: string | null;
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
  /** Stage 13 — service duration in whole minutes; null when unset. */
  durationMinutes: number | null;
  /** Stage 13 — server-derived: SERVICE + published + duration set. */
  bookable: boolean;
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

/**
 * Short payment label from an authoritative attempt status (Stage 16).
 * Returns null when there is no attempt — callers render "Not started".
 * Labels only; success is claimed only for real SUCCEEDED state.
 */
export function paymentStatusLabel(status: string | null | undefined): string | null {
  switch (status) {
    case "SUCCEEDED":
      return "Succeeded";
    case "PENDING":
      return "Pending";
    case "INITIATED":
      return "Started";
    case "FAILED":
      return "Failed";
    case "CANCELLED":
      return "Cancelled";
    case "EXPIRED":
      return "Expired";
    default:
      return null;
  }
}

/**
 * Date + time line following Flopram's existing display convention
 * (short month/day/year + hour/minute in the viewer's locale).
 * Returns "" for missing/invalid input — never throws, never fabricates.
 */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const date = d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${date} · ${time}`;
}

/**
 * Bookings (Stage 13). Server-authoritative scheduling record — the
 * client renders times from UTC ISO strings in the booking's timezone
 * and never declares availability itself. No payment state here.
 */
export type BookingStatus =
  | "REQUESTED"
  | "CONFIRMED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED"
  | "NO_SHOW";

export interface BookingParty {
  userId?: string;
  id?: string;
  businessName?: string | null;
  username: string | null;
  avatar: string | null;
  isVerified?: boolean;
}

export interface Booking {
  id: string;
  bookingNumber: string;
  status: BookingStatus;
  serviceName: string;
  catalogItemId: string | null;
  /** UTC ISO instants; render with `timezone` below. */
  startAt: string | null;
  endAt: string | null;
  /** IANA zone the booking was scheduled in (display context). */
  timezone: string;
  customerNote: string | null;
  businessNote: string | null;
  cancelReason: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  business: BookingParty | null;
  customer: BookingParty | null;
}

export interface BusinessDayHours {
  id?: string;
  dayOfWeek: number; // 0 = Sunday … 6 = Saturday
  openMinutes: number;
  closeMinutes: number;
  isClosed: boolean;
}

export interface AvailabilitySlot {
  /** UTC ISO instants; render with the response `timezone`. */
  startAt: string;
  endAt: string;
}

export interface AvailabilityResponse {
  date: string;
  timezone: string;
  durationMinutes: number;
  open: { openMinutes: number; closeMinutes: number } | null;
  slots: AvailabilitySlot[];
}

/** "Mon, Feb 2 · 10:00 – 11:00" in the booking's own timezone. */
export function formatBookingWhen(b: Pick<Booking, "startAt" | "endAt" | "timezone">): string {
  if (!b.startAt) return "";
  const zone = b.timezone || "UTC";
  const fmt = (iso: string, opts: Intl.DateTimeFormatOptions): string => {
    try {
      return new Date(iso).toLocaleString(undefined, { timeZone: zone, ...opts });
    } catch {
      return new Date(iso).toLocaleString(undefined, opts);
    }
  };
  const day = fmt(b.startAt, { weekday: "short", month: "short", day: "numeric" });
  const start = fmt(b.startAt, { hour: "numeric", minute: "2-digit" });
  if (!b.endAt) return `${day} · ${start} (${zone})`;
  const end = fmt(b.endAt, { hour: "numeric", minute: "2-digit" });
  return `${day} · ${start} – ${end} (${zone})`;
}

/** "45 min" / "1 hr" / "1 hr 30 min" for service durations. */
export function formatDuration(minutes: number | null): string | null {
  if (typeof minutes !== "number" || !Number.isInteger(minutes) || minutes <= 0) return null;
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} hr` : `${h} hr ${m} min`;
}

/**
 * Operations hub (Stage 14). Read-only presentation projection over the
 * existing Order/Booking domains — the server stays authoritative and
 * no combined entity is persisted anywhere.
 */
export type ActivityKind = "order" | "booking";

export interface ActivityCounts {
  /** Orders not in a terminal state (real COUNT). */
  activeOrders: number;
  /** Non-cancelled bookings starting now or later (real COUNT). */
  upcomingBookings: number;
  /** PENDING orders + REQUESTED bookings (real COUNTs). */
  awaitingBusiness: number;
}

export interface ActivityFeedItem {
  kind: ActivityKind;
  /** Customer-cancelable right now (server re-checks on action). */
  cancelable: boolean;
  /** Legal next business statuses (server re-checks on action). */
  businessNext: string[];
  /** The domain's own public DTO. */
  item: CustomerOrder | Booking;
}

export interface ActivityResponse {
  counts: ActivityCounts;
  feed: ActivityFeedItem[];
}

/**
 * Transaction notifications (Stage 18). Read-only derived delivery
 * model: the server stays authoritative for orders/bookings/payments,
 * and these rows only say what happened. No combined entity is
 * persisted anywhere; deep links reuse existing detail screens.
 */
export type TxNotificationKind =
  | "ORDER_CREATED"
  | "ORDER_STATUS_CHANGED"
  | "BOOKING_CREATED"
  | "BOOKING_STATUS_CHANGED"
  | "PAYMENT_SUCCEEDED"
  | "PAYMENT_FAILED";

export type TxNotificationEntity = "order" | "booking" | "payment";

export interface TxNotification {
  id: string;
  kind: TxNotificationKind;
  title: string;
  body: string | null;
  entityType: TxNotificationEntity;
  entityId: string;
  read: boolean;
  createdAt: string | null;
}

/**
 * Transaction → chat context (Stage 15). A live server-derived projection
 * over one Order or Booking, held per open conversation and replaced when
 * another transaction is explicitly opened. Never stored, never trusted
 * from the client — the server re-derives it on every open.
 */
export type TransactionKind = "order" | "booking";

export interface TransactionContext {
  kind: TransactionKind;
  item: CustomerOrder | Booking;
}

/** Minimal request to open context: the transaction id only. */
export interface TransactionRequest {
  kind: TransactionKind;
  id: string;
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
  /** WhatsApp-style status quote (snapshot — survives status deletion). */
  quotedStatus?: {
    id: string;
    text: string | null;
    mediaUrl: string | null;
    mediaType: string | null;
    backgroundColor: string;
    username: string;
  } | null;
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
