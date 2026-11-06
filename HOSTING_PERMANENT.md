# Flopram — Permanent Hosting (flopram.com)

Your 3-page site (Home `/`, Features `/features`, Download `/download` v3.2.1) + Web App (`/chat`) + API (`/api`) is ready for **Vercel + Render**. Current quick tunnels (`trycloudflare.com`) stay live until permanent is up.

## 1. What You Have Now (Ready)
- **Repo:** `C:\Users\REALTECH\Favorites\FLOPRAM-main\FLOPRAM-main` — `git init` + `commit 47b8bd9` (Home/Features/Download + glassmorphism bento)
- **Configs:** `vercel.json` (Next.js, rewrites to Render API), `render.yaml` (Node, health `/api/health`), `client/capacitor.config.ts`, `client/src-tauri/tauri.conf.json`, `.github/workflows/release.yml`
- **Build:** `client: npm run build` → 10 routes `/`, `/download`, `/features`, `/chat`, `/admin` etc. `✓ Compiled`, `server: npm run build` → `dist`
- **DB:** Local `postgres:5432/flopram` (empty after wipe) — needs managed `Neon` for prod
- **Live quick:** `https://certificates-proc-written-compaq.trycloudflare.com` (client) + `https://owners-said-survivors-experience.trycloudflare.com` (API) — keep until permanent

## 2. Permanent Steps — Do Together (15 min)

### A. GitHub (once)
```powershell
# 1) Login (browser will open)
& "C:\Program Files\GitHub CLI\gh.exe" auth login
# choose GitHub.com → HTTPS → Yes → Authenticate via browser

# 2) Create private repo + push (from FLOPRAM-main folder)
cd "C:\Users\REALTECH\Favorites\FLOPRAM-main\FLOPRAM-main"
& "C:\Program Files\GitHub CLI\gh.exe" repo create flopram --private --source=. --push
# — OR without gh —
# 1. Go https://github.com/new → Create empty private `flopram`
# 2. git remote add origin https://github.com/<you>/flopram.git
# 3. git branch -M main; git push -u origin main
```

### B. Database (free, 2 min)
1. Go https://console.neon.tech → New Project `flopram` → copy `DATABASE_URL` (starts `postgresql://...`)
2. One-time schema push:
```powershell
$env:DATABASE_URL="postgresql://...your-neon-url..."
cd server; npx prisma db push; cd ..
```

### C. API on Render (Blueprint, 3 min)
1. https://dashboard.render.com → **New + → Blueprint** → Connect `flopram` repo
2. Render reads `render.yaml` → creates `flopram-api`
3. Fill env vars when prompted:
   - `DATABASE_URL` = your Neon URL
   - `CLIENT_URL` = `https://<your-vercel>.vercel.app` (you'll get this in next step, can update later)
   - `JWT_SECRET` → Generate
   - `GEMINI_API_KEY`, `DISCORD_*`
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` are required for persistent production media uploads. Without them, the API rejects production uploads instead of saving files that will disappear on redeploy.
4. Deploy → note `https://flopram-api-xxxx.onrender.com` → check `https://.../api/health` → `{"status":"ok"}`

### D. Web on Vercel (2 min)
1. https://vercel.com → **Add New → Project** → Import `flopram` repo
2. Settings:
   - **Framework Preset:** Next.js
   - **Root Directory:** `client`
   - **Env Vars:** `NEXT_PUBLIC_API_URL=https://flopram-api-xxxx.onrender.com`, `NEXT_PUBLIC_SOCKET_URL=https://flopram-api-xxxx.onrender.com`
3. Deploy → you get `https://flopram-xxxx.vercel.app` (or `flopram.com` if you add domain)
4. **Custom domain (flopram.com):** Vercel → Project → Settings → Domains → Add `flopram.com` + `www.flopram.com` → add `CNAME`/`A` records as shown → `https` auto

### E. Wire Together
1. Back in **Render** → `flopram-api` → Environment → set `CLIENT_URL=https://flopram.vercel.app` (or `https://flopram.com`) and `OAUTH_REDIRECT_BASE=https://flopram-api-xxxx.onrender.com` → **Manual Deploy → Deploy latest commit**
2. In **Discord Dev Portal** (if using) → OAuth2 → Redirects → add `https://flopram-api-xxxx.onrender.com/api/auth/oauth/discord/callback`

### F. Downloads (no store)
- **Desktop/Linux:** `git tag v3.2.1 && git push --tags` → `.github/workflows/release.yml` builds `Tauri` (`msi`, `AppImage`, `deb`, `dmg`) + `Capacitor` `apk` → appears on `https://github.com/<you>/flopram/releases` → `/download` hub auto-lists via `https://api.github.com/repos/<you>/flopram/releases/latest` (cached via `lib/cache.ts`)
- **iOS:** No IPA without Apple Dev → PWA: `Safari → Share → Add to Home Screen` (already in Download hub)

## 3. Verify Permanent
- `https://flopram.vercel.app/` → Hero + 6-platform strip + bento
- `https://flopram.vercel.app/features` → 3 audiences
- `https://flopram.vercel.app/download` → 6 cards `v3.2.1` + QR + System Requirements accordion
- `https://flopram.vercel.app/chat` → Web App (requires login)
- `https://flopram-api-xxxx.onrender.com/api/health` → `{"status":"ok"}`

## 4. Keep Quick Tunnels as Fallback Until Permanent
Your current tunnels stay live while you do the above:
- Client: `https://certificates-proc-written-compaq.trycloudflare.com`
- API: `https://owners-said-survivors-experience.trycloudflare.com`
To stop: `taskkill /F /IM cloudflared.exe`

## 5. Local Dev Remains
```powershell
cd "C:\Users\REALTECH\Favorites\FLOPRAM-main\FLOPRAM-main"
.\start-all.bat  # or server/start-server.bat + client/start-client.bat
# http://localhost:3000  + http://localhost:4000/api/health
```

Need me to run `gh repo create` or `vercel deploy` together now? Say `go` and I'll execute with your GitHub/Vercel login.
