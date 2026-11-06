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
