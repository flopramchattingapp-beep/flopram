# Flopram native Android — original-product audit and gap report

Date: 2026-12-02
Web reference: `client/` in this repository (authoritative product)
Native target: `android-native/` (`com.flopram.app`)

This document records the first stage of the parity work: what the original
Flopram client actually contains, what the native client implements today, and
what is still missing. It is a working document; every implementation stage
must update it.

## Implementation update — 2026-12-05

The inventory in §3 is the original 2026-12-02 audit. The native client has
since moved well past it; where the two disagree, this update is authoritative.

Implemented and compiling (`:app:compileDebugKotlin` passes):

- **Design system** — canonical brand `#2f7bff`/`#1f63e0`/`#5b93ff`, cyan,
  violet, ink surfaces, Plus Jakarta Sans, hairline borders, shared Flopram
  sheets/dialogs/action rows/avatars. Legacy accent preferences are migrated.
- **Navigation** — permanent Home, Chats, Spaces, You dock; Calls and AI stay
  contextual; Spaces contains Updates, Channels and Communities.
- **Conversation** — real reply quotes, reactions, forwarding, copy, star,
  pin, edit, delete, message search, wallpaper, disappearing-message state,
  view-once, polls, scheduled sends, payment/location/contact cards, and a
  full-screen media viewer.
- **Voice notes** — real playable bubbles with play/pause, progress, duration,
  waveform and error state, backed by `voiceDuration`/`voiceWaveform`.
  Android and web consume the same uploaded media.
- **Media editing** — image crop/rotate/flip and video trim/preview before
  upload, including status and profile flows.
- **Updates/Status** — personal and group status tabs, group-status loading,
  viewer with segment/tap navigation, likes, delete routing per status type,
  viewed-by list, and WhatsApp-style replies into the author's direct chat.
- **Spaces** — channel follow/discover, create/edit/delete, posts with media;
  communities list/detail/join/leave/create; group information and admin
  management (edit, members, roles, invites, leave/delete).
- **Hubs** — Saved, Files, Payments, Orders and chat folders are real screens
  backed by their authenticated APIs.
- **Web fix** — `vercel.json` now allows remote `https:`/`data:` media so web
  voice notes are no longer blocked by CSP. Forwarding preserves voice
  duration and waveform server-side.
- **Release artifact** — signed `4.3.2 (50102)` APK published at
  `https://flopram.vercel.app/native-test`; SHA-256
  `58650115c5313e22c034dba2f03035afea135cd46a22f5c40548918c9a1a4df9`.

Still open and release-blocking:

- No physical device or emulator has exercised layout, playback, notifications
  or calls. Build/artifact verification is not functional verification.
- Real two-way calling still requires two devices/accounts and TURN, with
  remote audio, remote video, mute/camera/speaker, renegotiation and teardown
  observed end to end.
- Killed-app push needs a Firebase project, `google-services.json` and server
  FCM credentials.
- Dark Chambers remains excluded until its client-side E2EE and onion-room
  semantics are reproduced and verified.
- The full server Jest suite needs PostgreSQL.
- Vercel's GitHub integration must be reconnected to
  `flopramchattingapp-beep` after the transfer before the next deployment.

## 1. Method

Inspected:

- `client/components/mobile/FlopramShell.tsx`, `YouPanel.tsx`, `ChatActionSheet.tsx`, `AttachSheet.tsx`
- `client/components/HomeView.tsx`, `ConversationList.tsx`, `ChatWindow.tsx`,
  `ChatHeader.tsx`, `MessageBubble.tsx`, `MessageInput.tsx`, `MediaMessage.tsx`,
  `VoiceMessageBubble.tsx`, `ForwardModal.tsx`, `MediaViewer.tsx`,
  `WallpaperPicker.tsx`, `NewChatModal.tsx`, `GroupInfoPanel.tsx`,
  `UserProfileModal.tsx`, `BusinessDiscovery.tsx`, `BusinessProfileView.tsx`,
  `CallsPanel.tsx`, `VideoCall.tsx`, `StatusPanel.tsx`, `StatusCreator.tsx`,
  `StatusViewer.tsx`, `ChannelsPanel.tsx`, `ChannelView.tsx`,
  `CommunitiesPanel.tsx`, `SettingsPanel.tsx`, `Labs.tsx`, `GhostChat.tsx`,
  `SavedMessagesPanel.tsx`, `FilesView.tsx`, `PaymentsView.tsx`,
  `AIPanel.tsx`, `AIChatWindow.tsx`, `NotificationsView.tsx`,
  `MobileAppUpdater.tsx`, `Logo.tsx`, `nav.ts`.
- `client/lib/api.ts`, `socket.ts`, `media.ts`, `design-tokens.ts`,
  `client/tailwind.config.ts`, `client/app/globals.css`, `vercel.json`,
  `client/next.config.mjs`.
- `server/src/routes/{chats,messages,calls,statuses,channels,communities,launch,ai}.ts`,
  `server/src/sockets/index.ts`, `server/prisma/schema.prisma`.
- Native: every file under
  `android-native/app/src/main/java/com/flopram/nativeapp/`, with detailed reads
  of `FlopramMainShell.kt`, `MainActivity.kt`, `NativeExperience.kt`,
  `FlopramCallManager.kt`, `NativeMessageActions.kt`, `InlineMessageAudio.kt`,
  `NativeAppUpdater.kt`, `FlopramNotifications.kt`, and the manifest.

Not available during this audit: a physical device or emulator. Any runtime
claim below is explicitly marked as unverified.

## 2. Original navigation model

`client/components/nav.ts` defines six `Destination` values because Updates and
Channels are also addressable at the shell level, but the mobile dock groups
them under Spaces. The mandatory primary destinations in the product brief are:

1. Home
2. Chats
3. Spaces (Updates / Channels / Communities)
4. You

Contextual full-screen views (dock hides, back returns): Channels, Status
(Updates), Files, Payments, Settings, Calls, Assistant.

`FlopramShell` also exposes a destination grid, a global search sheet, a new
chat action, and a Ghost Mode entry. The native app currently has a four-tab
dock plus a grid menu; Ghost Mode is reachable only through
Settings → Advanced & Diagnostics → Labs, per the earlier security decision.

## 3. Original feature inventory vs native status

Legend: **OK** = present and backed by the real API; **PARTIAL** = present but
missing states/actions or using a generic interaction; **MISSING** = no native
implementation; **EXCLUDED** = deliberately not implemented because it would
contradict a requirement or has no backend support.

### 3.1 Shell and navigation

| Original | Web source | Native status |
|---|---|---|
| Four primary destinations Home/Chats/Spaces/You | `nav.ts`, `FlopramShell` | OK |
| Spaces hub → Updates, Channels, Communities | `FlopramShell`, `SpacesView` | OK |
| Contextual Calls and AI | `FlopramShell` | OK (grid + Home actions) |
| Global search across chats/users/messages | `GlobalSearch.tsx` | PARTIAL — searches loaded chats only |
| Destination grid / app launcher | `FlopramShell` | OK |
| New conversation action | `NewChatModal` | MISSING in native header (API exists) |
| Saved Messages entry | `SavedMessagesPanel` | MISSING (Home "Saved" wrongly opens You) |
| Files entry | `FilesView` | MISSING |
| Payments entry | `PaymentsView` | MISSING |
| Orders entry | `OrdersView`, `YouPanel` | MISSING |
| Chat folders entry | `ChatFolderModal` | MISSING |
| Ghost Mode entry | `GhostModeButton`, `GhostChat`, `Labs` | OK (Labs-only by decision) |
| Hardware back dismisses overlays first | `hardwareBack.ts` | PARTIAL — Compose dialogs handle back; no stack for custom sheets yet |
| Edge-swipe back from conversation | `FlopramShell` | MISSING |

### 3.2 Home

| Original | Native status |
|---|---|
| Logo, "Flopram" label, page title | OK |
| Time-of-day greeting + real display name | OK |
| Current date | OK |
| Smart display: unread, unseen updates, missed calls, active chats | PARTIAL — counters are real, but the main headline only mentions updates/unread; no tap targets |
| Updates rail with own status, followed users, unseen ring, create action | PARTIAL — renders; own status opens Updates instead of the creator; unseen ring uses a plain border |
| Quick actions: New chat, AI, Calls, Saved, Channels, Discover | PARTIAL — five equal-width cards can clip on small screens; "Saved" opens You; Channels entry missing |
| Recent conversations with real avatar, preview, timestamp, unread | PARTIAL — Home "Continue" has no timestamp and no muted/pinned indicators |
| Empty / loading / error states | PARTIAL — no skeleton or retry for Home |
| Explore Flopram section (Channels, Updates, Businesses) | MISSING |

### 3.3 Chats

| Original | Native status |
|---|---|
| Search field | OK (client-side over loaded chats) |
| Filters All/Unread/Groups/Archived/Contacts | OK |
| Pinned-first sorting | MISSING — native sorts unread then date; `pinnedMessageId` not parsed |
| Active-now vs Recent vs Earlier sections | PARTIAL — only "RECENT" |
| Avatar, name, preview, timestamp, unread badge, muted | PARTIAL — avatar/name/preview/time/unread OK; muted not shown |
| Group indicator | MISSING |
| Typing indicator | MISSING (Socket.IO typing events not consumed natively) |
| Delivery/read indicator in list | MISSING |
| Long-press: info, mute, archive, clear, delete | PARTIAL — actions exist through a generic `AlertDialog`; no custom Flopram sheet |
| Mark read/unread | MISSING |
| New chat (direct + group) | MISSING (API `POST /chats` supports both) |
| Archived filter visibility rule | OK |
| Empty state per filter | PARTIAL — one generic empty state |

### 3.4 Conversation

| Original | Native status |
|---|---|
| Back, avatar, name, presence | OK |
| Voice/video call buttons | OK (calls themselves partially verified — see §3.7) |
| Conversation options | PARTIAL — generic AlertDialog; only smart replies, profile, calls, share contact |
| Encryption/security banner | OK — truthful "not end-to-end encrypted" |
| Text, image, video, audio, file messages | PARTIAL — audio is a raw filename + embedded ExoPlayer, not the voice-note component |
| Replies and reply quotes | OK |
| Reactions | OK |
| Forwarded-message label | MISSING |
| Edited label and edit history | PARTIAL — "(edited)" parsed from one field only; no history |
| Starred indicator | MISSING |
| Pinned-message banner | MISSING |
| Long-press: reply, copy, forward, save, star, pin, edit, delete | PARTIAL — only react, reply, delete |
| Swipe-to-reply | MISSING |
| Composer: text, attach photo/video/file, voice note, send | OK |
| Composer: keyboard resize, draft per chat, retry, send states | PARTIAL — draft is cleared on chat switch; no delivered/failed per-message state; pending messages exist |
| Attachment sheet | PARTIAL — generic AlertDialog |
| Media before upload: preview/crop/rotate/trim/caption | MISSING |
| Media viewer with zoom and actions | MISSING |
| Wallpaper picker | MISSING |
| Disappearing messages indicator | MISSING |
| View-once media | MISSING |
| Poll messages | MISSING |
| Payment messages | MISSING |
| Message search inside conversation | MISSING |
| Group info / members / admin actions | PARTIAL — group member count and common groups only |
| User profile modal with actions | PARTIAL — basic preview dialog |
| Forward target picker | MISSING |

### 3.5 Media and voice notes

| Original | Native status |
|---|---|
| `VoiceMessageBubble` with play/pause, waveform, duration, error | MISSING — `InlineMessageAudio` is a generic Media3 `PlayerView` inside the bubble and prints the storage filename |
| Correct duration (`voiceDuration`) | BUG — parser reads `duration`, so voice notes show no duration |
| Waveform (`voiceWaveform`) | BUG — not parsed |
| Authenticated/absolute media URLs | OK (`absoluteMediaUrl`) |
| Single active audio player | MISSING — every message can play simultaneously |
| Release players on dispose | OK for MediaMessageVideo/Audio; not coordinated |
| Recording with microphone permission | OK (M4A/AAC) |
| Recording cancel / too-short handling | OK |
| Web voice-note playback | BUG — deployed `vercel.json` CSP allows `media-src 'self' blob:` only, while web audio resolves to `https://flopram.onrender.com/uploads/...`, so the browser blocks playback |
| Image editor (crop/rotate/flip/aspect/caption) | MISSING |
| Video editor (trim/preview/mute/thumbnail/caption) | MISSING |
| Profile photo select/crop/upload | PARTIAL — picker + upload, no crop/preview |
| Status media select/preview/edit | PARTIAL — picker + upload, no crop; preview exists |
| Upload progress / retry / zero-byte guards | PARTIAL — guards exist server-side; native has a single busy flag |

### 3.6 Status / Updates

| Original | Native status |
|---|---|
| My status, followed statuses, unseen state | OK |
| Create text/image/video status | OK |
| Status viewer with progress and tap navigation | OK |
| Reply to status | MISSING |
| Like/unlike, view count, viewer list | PARTIAL — like/delete; no viewer list |
| Privacy/audience selection | MISSING (server status privacy exists) |
| Expiration display | PARTIAL (`statusAge`) |
| Group statuses | MISSING |

### 3.7 Calls (release-blocking)

Native has a substantial WebRTC stack (`FlopramCallManager.kt` 54 KB,
`FlopramCallService.kt`, `FlopramCallUi.kt`, notification actions), but this
audit could not exercise it. Source-level review is still in progress. The
required evidence remains two real devices with two accounts, bidirectional
audio, remote video, mute/camera/speaker controls, and clean teardown. A green
build is not evidence.

Known gaps to verify/fix:

- Native signaling must match `client/components/VideoCall.tsx` and
  `server/src/sockets/index.ts` event names/payloads exactly.
- TURN/STUN configuration must match the server-issued ICE configuration.
- Audio focus, speaker routing, and foreground-service lifecycle on lock screen.
- Notification answer must join the same call session without duplicate ringing.
- Remote video must attach after renegotiation and on reconnect.

### 3.8 Spaces — Channels

| Original | Native status |
|---|---|
| My channels / discover / search | OK |
| Follow / unfollow | OK |
| Channel detail, posts, media | PARTIAL — text and single media; no reactions/delete UI |
| Create channel / edit / delete | MISSING |
| Post composer with media | PARTIAL — text only |
| Notifications / mute | MISSING |

### 3.9 Spaces — Communities

| Original | Native status |
|---|---|
| List, detail, join/leave | OK |
| Create community | OK |
| Members, groups, announcement permissions | PARTIAL — listing/detail; no member management UI |
| Moderation actions | MISSING |

### 3.10 You / Settings

Native `ProfileScreen` is a combined profile + settings menu with many real
backend-backed options. The web `YouPanel` is a distinct identity card with
Saved/Orders/Folders/Ghost/Dark Chambers/Settings rows.

| Original | Native status |
|---|---|
| Profile card, avatar, edit profile | PARTIAL — avatar upload, no name/about edit UI |
| Privacy (read receipts, last seen, photo, about, status, groups) | OK |
| Security notifications, 2FA, app lock, linked devices | OK |
| Notifications preferences | PARTIAL — local notification settings |
| Appearance / accent / launcher icon | OK |
| Language | MISSING |
| Storage/data | PARTIAL — storage endpoint wired into diagnostics? Not surfaced as a settings screen |
| Orders / payments | MISSING |
| Saved messages | MISSING |
| Chat folders | MISSING |
| Ghost Mode labs | OK |
| Dark Chambers | MISSING (EXCLUDED until backend semantics are verified) |
| Help / diagnostics / update check | OK |
| About / version | OK |

### 3.11 Business discovery

| Original | Native status |
|---|---|
| Initial discovery without typing | OK — queries on launch |
| Search debounce | OK (250 ms) |
| Categories | OK |
| Loading / error / retry | PARTIAL — linear progress + error text; no retry control, no empty state |
| Business cards with logo/name/category/location/verified | PARTIAL — no verified badge |
| Business profile with products/services | PARTIAL — dialog with description/location only |
| Contact business / start chat | OK |
| Inquiry about catalog item | MISSING |
| Owner management entry | MISSING |

### 3.12 Other original surfaces not present natively

- AI chat window (native has an AI tools screen, not the conversation UI).
- Calls history is present; favourites and call-back actions partial.
- Files view.
- Payments / wallet / transactions.
- Orders and bookings.
- Broadcast lists.
- Chat folders.
- Saved messages / starred messages.
- Message forwarding.
- Message pin/star.
- Polls.
- Stickers.
- Wallpapers.
- Translation.
- View-once and spoiler messages.
- Notifications centre.
- Onboarding.
- Admin panel.
- Global search across users/messages.
- App lock gate on launch (settings toggle exists; verify enforcement).
- Linked-device QR pairing.

## 4. Structural gaps

1. **No ViewModel/Repository separation.** `MainActivity.kt` owns ~1,600 lines of
   state and transport calls; `FlopramMainShell.kt` is ~5,000 lines. New work
   should extract repositories and screen state rather than growing these files.
2. **Generic Material dialogs** are used for Flopram actions (chat actions,
   conversation options, attachments, business profile). The brief requires
   Flopram-native sheets/dialogs.
3. **No typing/read-receipt socket consumption** in the native shell.
4. **No per-chat drafts.** One `messageDraft` is shared across conversations.
5. **No media editing pipeline.**
6. **No instrumentation tests** for navigation, messaging, uploads, or calls.
7. **No device/emulator evidence.** All current APK claims are build/artifact
   claims only.

## 5. Verified defects found during this audit

1. **Web voice notes are blocked by CSP.** `vercel.json` sets
   `media-src 'self' blob:` but `resolveMediaUrl()` returns
   `https://flopram.onrender.com/uploads/...` for web. Fix the CSP.
2. **Native voice-note duration is never read.** Server returns
   `voiceDuration`; `parseMessages()` reads `duration`.
3. **Native voice notes render as a filename + generic player.** The web
   component shows a play button, waveform, and duration.
4. **Native "Saved" quick action opens You.** It exposes no saved messages.
5. **Native Home quick actions are five equal-weight cards in one row** and can
   clip labels on narrow screens.
6. **Native chat rows do not surface muted/pinned/group state**, although the
   server returns the data.
7. **Native message actions omit forward/star/pin/edit/copy**, although every
   endpoint exists.
8. **Native conversation options use generic `AlertDialog`s.**
9. **Native list rows use a hard-coded blue gradient** instead of real brand
   tokens and the original `#2f7bff` family.
10. **CI auto-publishes on every branch push** and previously replaced the
    manually verified 4.3.1 preview with a 4.2.x candidate. Publishing must be
    explicit, never a side effect of a push.

## 6. Implementation order for the next stages

1. Design foundation: canonical tokens + Flopram sheet/dialog/action-row/
   empty-state components.
2. Voice notes: native bubble + duration/waveform parsing + single playback +
   web CSP fix.
3. Messaging actions: copy/forward/star/pin/edit, pinned banner, chat list
   mute/archive/clear/delete/mark-read, new direct/group chat.
4. Media editing: image crop/rotate/flip and profile/status flows; then video
   trim if Media3 Transformer can be added without breaking the APK size budget.
5. Calls: protocol diff against web, real-device test matrix.
6. Remaining surfaces: Saved, Files, Payments, Orders, Folders, Channels create/
   edit, Communities moderation, AI chat.
7. Tests: unit + Compose UI + two-device call/media matrix.

## 7. Honest release position

The live 4.3.2 artifact is compile/static/artifact-verified and
signature-verified. It has not been exercised on a physical device by this
machine. Do not describe it as functionally complete, call-tested, or
voice-note-tested until the device matrix in §3.7/§3.5 is executed.
