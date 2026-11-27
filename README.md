# ⛺ SpeakCamp

> *"Go to speaking camp every day."*

**SpeakCamp** is a full-stack English-speaking practice web app and installable PWA. Create time-boxed **Camps**, practice **Shadowing** (YouTube library A1–C2 + AI-generated 1-minute voices) and **Repeat Talk (4/3/2)** fluency drills, receive **automatic speech evaluation** (WPM, long pauses, filler words, grammar, sentence structure, pronunciation, comfort), fix recurring mistakes in **Fix Your Mistakes**, and stay consistent with **streaks, points, levels, skins, and Web Push reminders**.

---

## ✨ Features

- **Camps:** Create unlimited speaking camps with custom durations, practice weekdays, exercises, metrics, goals, DayGrid calendar, and **Before/After completion summaries** (first 3 vs. last 3 days).
- **Today (Practice Home):** Hero Streak Card (with total practice days), daily quote with Read-Aloud micro-practice, current camp progress ring, and auto-generated daily checklist.
- **Shadowing:** CEFR A1–C2 video library (YouTube IFrame API with speed, A–B loop, synced transcript, sticky autosaving timer), optional mic recording alignment (`shadow_accuracy`, `shadow_completeness`, `shadow_pace_match`, `shadow_prosody`), and **AI 1-minute voice generator** (Gemini script + Gemini TTS).
- **Repeat Talk (4/3/2):** 14 built-in categories × 140+ prompts (plus custom categories/topics), 4/3/2 · 3/2/1 · 4/3/2/1 · 2/1.5/1 · custom patterns, focus mode with live waveform/VAD/captions, round-to-round deltas, content retention, and side-by-side **Retest myself**.
- **Automatic Evaluation:** Verbatim STT (Gemini / Groq Whisper / optional Deepgram), CAF analysis (Gemini / Groq Llama with automatic failover), pure TypeScript metric formulas (`src/lib/metrics/`), and **optional Azure Speech Pronunciation Assessment** (phoneme-level scoring + scripted mode for shadowing).
- **Progress:** Single-number KPI row, current camp ring + timeline, interactive `<MetricChart>` grid (max 3 per row), goals tracker, and 52-week practice heatmap.
- **Fix Your Mistakes:** Recurring errors ranked by frequency × recency with AI-generated spoken drills and mastery progression.
- **Gamification & Shop:** Timezone-aware streaks with auto Streak Freeze, points ledger, camp-themed levels, 7 token-driven themes (`midnight`, `daybreak`, `forest`, `ocean`, `sakura`, `neon-night`, `desert-sun`), power-ups, and AI credits.
- **History, Privacy & PWA:** Filterable forever archive with inline audio playback, full **JSON data export**, permanent **account deletion**, offline IndexedDB recording backup, installable PWA, and Web Push notifications with quiet hours.

---

## 🛠 Local Development

### Prerequisites
- **Node.js 20+** and **pnpm** (`npm i -g pnpm`)
- A free **Supabase** project
- A **Google Gemini API key** ([aistudio.google.com/apikey](https://aistudio.google.com/apikey)) and/or a **Groq API key** ([console.groq.com/keys](https://console.groq.com/keys))

### Setup
1. Install dependencies:
   ```bash
   pnpm install
   ```
2. Copy `.env.example` to `.env.local` and fill in your keys:
   ```bash
   cp .env.example .env.local
   ```
3. Run the SQL migrations in `supabase/migrations/` (`0001_init.sql` through `0009_notifications_push.sql`) in your Supabase SQL Editor (in numerical order).
4. Start the dev server:
   ```bash
   pnpm dev
   ```

### Useful Commands
```bash
pnpm dev          # Start local dev server
pnpm lint         # Run ESLint
pnpm typecheck    # Strict TypeScript check
pnpm test         # Run Vitest unit tests
pnpm e2e          # Run Playwright E2E smoke tests
pnpm build        # Production build
pnpm db:types     # Regenerate src/types/database.ts from linked Supabase project
```

---

## 🚀 Deploying SpeakCamp

### Option 1: Deploy to Vercel (Free Hobby Tier — Recommended)

SpeakCamp is engineered to run **100% free on Vercel Hobby + Supabase Free**:
- Audio recordings upload **directly to Supabase Storage via signed URLs** (`/api/recordings/upload-url` → direct `PUT` → `/api/recordings/confirm`) at 64 kbps speech bitrate, so recordings up to 25 MB never hit Vercel's 4.5 MB serverless payload limit.
- AI evaluation and TTS routes use `maxDuration = 60` (supported on Vercel Hobby).
- HTTPS is automatic, which is required for browser microphone capture (`getUserMedia`), PWA install, and Web Push notifications.

#### Step-by-step Vercel deploy
1. **Push your repository** to GitHub, GitLab, or Bitbucket.
2. Go to [vercel.com/new](https://vercel.com/new), import the repository, and keep the default **Next.js** framework settings (`pnpm build`).
3. **Add Environment Variables** in Vercel Project Settings → Environment Variables:
   - **Required:**
     - `NEXT_PUBLIC_SUPABASE_URL`
     - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
     - `SUPABASE_SERVICE_ROLE_KEY`
     - `GEMINI_API_KEY` (and/or `GROQ_API_KEY`; set `AI_PROVIDER=auto`)
     - `CRON_SECRET` (generate a random 32+ char secret, e.g. `openssl rand -hex 32`)
     - `NEXT_PUBLIC_APP_URL` (your production URL, e.g. `https://speakcamp.vercel.app`)
   - **Optional (Web Push reminders):**
     - Generate keys once: `npx web-push generate-vapid-keys`
     - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT=mailto:you@example.com`
   - **Optional (Phoneme-level pronunciation + scripted shadowing):**
     - `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION` (e.g. `eastus`), optional `AZURE_SPEECH_LANGUAGE=en-US`
   - **Recommended (Nova-3 verbatim STT, word-timestamp pause/WPM fusion & Aura-2 fast MP3 TTS — $200 free credit, no card):**
     - `DEEPGRAM_API_KEY`
4. **Configure Supabase Auth Redirect URLs:**
   - In Supabase Dashboard → **Authentication → URL Configuration**:
     - Set **Site URL** to `https://your-app.vercel.app`
     - Add `https://your-app.vercel.app/auth/callback` to **Redirect URLs**.
5. **Set up Free Hourly Crons (Reminders & Streak Rollover):**
   > **Why not `vercel.json` crons?** Vercel's free Hobby plan only allows cron jobs once per day. Because SpeakCamp supports per-user local timezones, reminders and streak rollover run hourly.
   - **Method A — Supabase `pg_cron` + `pg_net` (free, built into Supabase):**
     Enable the `pg_cron` and `pg_net` extensions in Supabase Dashboard → Database → Extensions, then run in the SQL Editor (replacing your URL & `CRON_SECRET`):
     ```sql
     select cron.schedule(
       'speakcamp-hourly-reminders',
       '0 * * * *',
       $$
       select net.http_get(
         url := 'https://your-app.vercel.app/api/cron/reminders',
         headers := '{"Authorization": "Bearer YOUR_CRON_SECRET"}'::jsonb
       );
       $$
     );

     select cron.schedule(
       'speakcamp-hourly-rollover',
       '5 * * * *',
       $$
       select net.http_get(
         url := 'https://your-app.vercel.app/api/cron/daily-rollover',
         headers := '{"Authorization": "Bearer YOUR_CRON_SECRET"}'::jsonb
       );
       $$
     );
     ```
   - **Method B — Free external scheduler (e.g. [cron-job.org](https://cron-job.org)):**
     Create two hourly GET jobs hitting `/api/cron/reminders` (`0 * * * *`) and `/api/cron/daily-rollover` (`5 * * * *`) with header `Authorization: Bearer YOUR_CRON_SECRET`.
6. **Verify:** Visit `https://your-app.vercel.app/api/health` → should return `{"ok":true,...}`.

---

### Option 2: Self-Host with Coolify (Docker)

If you prefer hosting on your own server or laptop with **Coolify**:
1. Create a new **Application** in Coolify connected to this Git repo and set **Build Pack** to **Dockerfile** (uses the included multi-stage [Dockerfile](./Dockerfile) with `BUILD_STANDALONE=true` and built-in `/api/health` healthcheck).
2. Add all environment variables from `.env.example`. Make sure `NEXT_PUBLIC_*` variables are marked as **Available at Buildtime** in Coolify so Next.js bundles them into the client.
3. Attach a domain with **HTTPS** (e.g., via Cloudflare Tunnel or Let's Encrypt in Coolify) — HTTPS is required for microphone access and Web Push.
4. In Coolify → **Scheduled Tasks**, add two hourly commands:
   - `0 * * * *` → `wget -qO- --header="Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3000/api/cron/reminders`
   - `5 * * * *` → `wget -qO- --header="Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3000/api/cron/daily-rollover`

---

## 📁 Documentation

| File | Purpose |
|---|---|
| [GEMINI.md](./GEMINI.md) | Agent system prompt, tech stack, and UI rules |
| [docs/01_PRD.md](./docs/01_PRD.md) | Full product requirements & acceptance criteria |
| [docs/02_DESIGN_SYSTEM.md](./docs/02_DESIGN_SYSTEM.md) | Token system, colors, typography, and layouts |
| [docs/03_ARCHITECTURE.md](./docs/03_ARCHITECTURE.md) | Architecture, database schema, and AI pipelines |
| [docs/04_METRICS.md](./docs/04_METRICS.md) | CAF evaluation metric definitions & formulas |
| [docs/05_ROADMAP.md](./docs/05_ROADMAP.md) | 12-phase build roadmap |
| [docs/CHANGELOG.md](./docs/CHANGELOG.md) | Chronological changelog |
