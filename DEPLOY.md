# Flopram — Deploy to GitHub + Render

## 1. Push to GitHub (one-time)
```powershell
cd C:\Users\REALTECH\FLOPRAM
git init
git add .
git commit -m "chore: branded splash + render blueprint"
gh auth login                          # if you have the GitHub CLI, otherwise skip
gh repo create flopram --private --source=. --push   # auto-creates & pushes
# — OR without gh CLI —
# 1. Create an empty private repo at https://github.com/new (name: flopram)
# 2. git remote add origin https://github.com/<you>/flopram.git
# 3. git branch -M main
# 4. git push -u origin main
```

`.gitignore` already excludes `.env` / `node_modules` / `.next` / `dist` — secrets never leave your machine.

## 2. Host the database (free)
- Create a free Postgres at https://console.neon.tech (or Supabase) → copy its `DATABASE_URL`.
- Paste it as the `DATABASE_URL` env var in Render (next step).
- One-time schema push:
  ```powershell
  $env:DATABASE_URL="postgresql://...your-neon-url..."
  cd server; npx prisma db push; cd ..
  ```

## 3. Deploy the API on Render
- https://dashboard.render.com → **New + → Blueprint** → connect the `flopram` repo.
- Render reads `render.yaml` and creates the `flopram-api` web service.
- Fill the prompted env vars: `DATABASE_URL`, `CLIENT_URL` (your Vercel URL once step 4 is done), `JWT_SECRET` (auto-generated), `GEMINI_API_KEY`, `DISCORD_*`, `CLOUDINARY_*`.
- Set all three `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` values before enabling uploads. The API now stores production uploads in Cloudinary so avatars, chat photos/videos, audio, statuses, and business images survive Render redeploys. Production uploads return an explicit error if persistent media storage is not configured. Existing files from Render's temporary local disk are not migrated automatically.
- Deploy → note the URL `https://flopram-api-xxxx.onrender.com` → `/api/health` should return `{"status":"ok"}`.

## 4. Deploy the client (Vercel — fastest)
- https://vercel.com → Import the same repo → Framework preset: **Next.js** → Root directory: `client`.
- Env var: `NEXT_PUBLIC_API_URL=https://flopram-api-xxxx.onrender.com` and `NEXT_PUBLIC_SOCKET_URL` the same.
- Deploy → you get `https://flopram.vercel.app` (or your custom domain).

## 5. Final wiring
- In Render, set `CLIENT_URL` and `OAUTH_REDIRECT_BASE` to your Vercel domain and redeploy.
- In Discord Developer Portal → OAuth2 → Redirects → add `https://flopram-api-xxxx.onrender.com/api/auth/oauth/discord/callback` (replace the temporary `trycloudflare.com` one).

## 6. Staged Android updates
- The Android app checks `client/public/mobile-updates/staging.json` from **Settings → Advanced → Staging app updates**.
- The mobile release workflow copies the signed, versioned APK into `client/public/downloads`, generates the staging manifest (including its SHA-256), and publishes both files. To generate the feed locally, place `Flopram-<version>-android.apk` in that downloads directory and run `npm run android:publish-update -- staging` from `client`.
- Keep Android `versionCode` increasing and sign every update with the existing Flopram release key. The app rejects non-HTTPS, cross-host, malformed, and older/equal updates and verifies the downloaded APK hash before opening Android's package installer.
- Android still requires the user to approve the install. The app cannot silently replace its own APK; first-time installation of a build without the updater still uses the normal install flow.

## 7. Android background model (no Firebase)

- The APK ships a small foreground service (`client/scripts/android-keepalive.js`) instead of FCM. With the process alive, the existing Socket.IO connection keeps delivering messages/calls, so `useNativeNotify` raises local notifications and WebRTC calls keep audio while the app is backgrounded.
- While a call is connecting or connected the service upgrades to `microphone|camera` foreground types (and drops back to `dataSync` when the call ends), so Android does not cut capture on backgrounding. The JS bridge is `window.FlopramKeepAlive` via `client/lib/keepAlive.ts`; all helpers are no-ops on web/Tauri.
- Honest limit: if Android force-stops the app, or an aggressive OEM kills it after swiping it from recents, no process remains to receive socket events. Notifications resume when the app is reopened. True killed-app delivery requires a push provider (FCM or a UnifiedPush distributor), which is intentionally not used.
- The service is injected on every CI build after `cap add android` and `android:manifest`; `android/` is gitignored. Run `npm run android:keepalive` from `client` after any local `cap add android`.
- The service pings `/api/health` every 4 minutes (under Render's free-tier idle window) so the API stays warm and the app opens instantly instead of timing out on a cold start.
- The foreground notice reflects the REAL socket state pushed from the WebView (`window.FlopramKeepAlive.setConnectionState`): connected / reconnecting / offline. It never claims a connection that isn't there.
- `window.FlopramKeepAlive.setImmersive(true|false)` hides the Android system nav/status bars (sticky immersive) for statuses and calls, so they truly cover the whole screen. As of 3.8.0 the intent is re-applied in `onWindowFocusChanged`, because Android silently restores the bars when an app loses/regains focus (this was the "immersive failed" bug).
- Notifications (3.8.0): message notifications are posted natively with an inline **Reply** action (`ReplyReceiver` → `flopram:quick-reply` CustomEvent → the open app sends via REST; if the app is closed the draft stays a notification-only affordance). Calls use a synthesized ringtone (`res/raw/flopram_ring.wav`). Notification permission is re-checked lazily on every notify attempt, and a denied OS permission is surfaced in Settings → Notifications with a "Turn on notifications" button.
- Reopen-to-welcome fix (3.8.0): the client previously cleared its saved session on ANY 401 (including the API's cold-start blips). Now a 401 is probe-verified against `/api/auth/me` before the session is dropped, and `/welcome` redirects signed-in users to `/chat`, so reopening the APK always resumes the session.
- Dock badges (3.8.0): `client/lib/badges.ts` adds honest, real-data-only badges — missed calls (calls history), channels with new posts (`_count.messages` growth), orders/portfolio (server unread transaction-event count + live `tx-event` bumps), and an update-available dot on You. Tabs with no real data source (AI, Communities) intentionally have no badge.
- Web parity (3.8.0): the landing page's "Get started" now leads to `/welcome`, matching the APK onboarding flow.
- Buddy (3.8.0): the welcome mascot winks on double-tap and celebrates the account anniversary (party hat + confetti, from the real `createdAt` field).
- **3.8.1 — on-device defect fixes (Android):**
  - Calls audio: the Android `Calls` notification channel is now `flopram-calls-v2`. Android channels are immutable, so the old `flopram-calls` channel (created without a sound by earlier builds) could never gain the ringtone on upgrade. `startRingtone()` also resumes a suspended `AudioContext` and primes it with a silent buffer, so the in-app ring is audible in the WebView.
  - Local builds: `build-android-local.bat` now runs `android:keepalive` (ringtone `res/raw/flopram_ring.wav` + foreground service), which CI already did.
  - Message delivery: message history uses `cacheThenNetwork()` (`client/lib/cache.ts`) — stale cache paints instantly but the promise ALWAYS resolves with fresh rows, fixing history that only appeared after an app refresh. Socket ack timeout is 4s (was 12s) with faster ping/pong liveness, so a half-open socket falls back to REST quickly.
  - Offline: new `client/lib/outbox.ts` persists text messages composed offline (per user, localStorage) and `chat/page.tsx` drains it on launch, on `online`, and every 20s. Pending bubbles survive restarts and are replaced by the server row on delivery. Statuses are cached (`StatusPanel`) like chats/messages.
  - Media: videos use `preload="auto"` (Android WebView does not paint a first frame with `metadata`). Channel/community/profile media and media URLs pasted in chat open in the in-app `MediaViewer`, never the system browser.
  - Video sharing: server upload allowlist adds `video/3gpp`, `video/3gpp2`, `video/x-matroska`, `video/x-msvideo`, `video/mpeg` (Android cameras record .3gp).
  - Statuses: composer accepts multiple photos/videos (one status per file, caption allowed over media, real video preview, upload progress). Viewer is true fullscreen, uses `object-contain`, and advances videos by their real duration (capped at 60s) instead of a fixed 5s. Replying to a status sends `quotedStatusId`; the server stores a `quotedStatus` JSON snapshot on the message and the chat renders a WhatsApp-style status quote card (survives status deletion; no schema relation).
