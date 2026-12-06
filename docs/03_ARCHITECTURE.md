# SpeakCamp — Architecture

---

## 1. System overview

```mermaid
flowchart LR
  subgraph Browser["Browser / PWA"]
    UI["Next.js React UI"]
    Rec["Recorder + Web Audio pause detection"]
    IDB["IndexedDB (unsent recordings)"]
    SW["Service Worker (push, offline shell)"]
  end
  subgraph Server["Next.js server (Vercel)"]
    SA["Server Actions"]
    API["Route Handlers /api/*"]
    AI["AI layer (providers)"]
  end
  subgraph Supabase
    Auth
    DB[("Postgres + RLS")]
    Store[("Storage: recordings, ai-audio")]
    Cron["pg_cron jobs"]
  end
  Gemini["Gemini API (STT, analysis, script, TTS)"]
  Azure["Azure Speech (pronunciation, optional)"]
  YT["YouTube IFrame / oEmbed"]

  UI --> SA --> DB
  Rec --> IDB --> API
  API --> Store
  API --> AI --> Gemini
  AI --> Azure
  UI --> YT
  Cron --> API
  API -- web push --> SW
  UI --> Auth
```

## 2. Tech stack

| Layer | Choice | Why |
|---|---|---|
| Framework | Next.js 15 App Router, React 19, TS strict | Full-stack in one repo, server actions, easy Vercel deploy |
| Styling | Tailwind v4 + shadcn/ui + Framer Motion | Fast, token-based theming |
| Charts | Recharts | Interactive, composable, React-native |
| State | Zustand (client), TanStack Query (client fetching) | Recorder/timer state, cache |
| Forms | React Hook Form + Zod | Typed validation shared client/server |
| Backend | Supabase (Auth, Postgres, Storage, pg_cron) | Auth + DB + files in one, RLS security |
| AI | Gemini API via `@google/genai` | One key for STT, LLM analysis, TTS |
| Pronunciation | Azure Speech Pronunciation Assessment (optional) | Industry-standard phoneme-level scores |
| Dates | date-fns, date-fns-tz | Timezone-correct streaks/camp days |
| Push | Web Push (`web-push`, VAPID) | Free reminders |
| Tests | Vitest, Playwright | Unit + e2e |
| Hosting | Vercel + Supabase cloud | Free tiers to start |

## 3. Folder structure

```
Speak_Camp/
├─ GEMINI.md                    # agent system prompt
├─ AGENTS.md
├─ README.md
├─ .env.example
├─ docs/                        # PRD, design system, architecture, metrics, roadmap, mockups, CHANGELOG
├─ public/
│  ├─ manifest.webmanifest
│  ├─ sw.js
│  └─ icons/ , illustrations/
├─ supabase/
│  ├─ migrations/               # 0001_init.sql, 0002_rls.sql, ...
│  └─ seed.sql                  # categories, topics, shop items, quotes
├─ src/
│  ├─ app/
│  │  ├─ (auth)/login/page.tsx
│  │  ├─ (auth)/signup/page.tsx
│  │  ├─ (auth)/onboarding/page.tsx
│  │  ├─ (app)/layout.tsx                 # sidebar + topbar shell
│  │  ├─ (app)/today/page.tsx             # home
│  │  ├─ (app)/progress/page.tsx
│  │  ├─ (app)/camps/page.tsx
│  │  ├─ (app)/camps/new/page.tsx
│  │  ├─ (app)/camps/[campId]/page.tsx
│  │  ├─ (app)/camps/[campId]/edit/page.tsx
│  │  ├─ (app)/shadowing/page.tsx         # library A1–C2
│  │  ├─ (app)/shadowing/video/[videoId]/page.tsx
│  │  ├─ (app)/shadowing/ai/page.tsx      # AI 1-minute voice
│  │  ├─ (app)/repeat-talk/page.tsx       # category tabs
│  │  ├─ (app)/repeat-talk/[categoryId]/page.tsx
│  │  ├─ (focus)/repeat-talk/session/[sessionId]/page.tsx   # full-focus layout
│  │  ├─ (app)/sessions/[sessionId]/page.tsx                # results page (any type)
│  │  ├─ (app)/learn/page.tsx             # Daily Lesson hub (replaces /fix-mistakes via 301)
│  │  ├─ (app)/learn/patterns/page.tsx    # Qualified detected patterns library
│  │  ├─ (app)/learn/patterns/[mistakeId]/page.tsx  # Optional extra practice drill
│  │  ├─ (focus)/learn/lesson/[lessonId]/page.tsx   # Full-focus 5-step lesson runner
│  │  ├─ api/lessons/[lessonId]/attempt/route.ts    # Spoken lesson & review attempt evaluator
│  │  ├─ (app)/history/page.tsx
│  │  ├─ (app)/shop/page.tsx
│  │  ├─ (app)/notifications/page.tsx
│  │  ├─ (app)/profile/page.tsx
│  │  ├─ api/recordings/upload/route.ts
│  │  ├─ api/analyze/[recordingId]/route.ts
│  │  ├─ api/ai/script/route.ts
│  │  ├─ api/ai/tts/route.ts
│  │  ├─ api/push/subscribe/route.ts
│  │  ├─ api/cron/reminders/route.ts
│  │  ├─ api/cron/daily-rollover/route.ts
│  │  ├─ layout.tsx, globals.css, page.tsx (redirect → /today)
│  ├─ components/
│  │  ├─ ui/                    # shadcn primitives
│  │  ├─ layout/                # Sidebar, Topbar, BottomNav, PageHeader
│  │  ├─ charts/                # MetricChart, ProgressRing, CampProgressLine, Heatmap
│  │  ├─ practice/              # Recorder, Countdown, RoundStepper, ShadowTimer, TranscriptView, ComfortPicker, AudioPlayer, YouTubePlayer
│  │  └─ gamification/          # PointsChip, LevelChip, LevelUpModal, ShopItemCard
│  ├─ features/
│  │  ├─ auth/        {actions.ts, schemas.ts, components/}
│  │  ├─ profile/
│  │  ├─ camps/       {actions.ts, queries.ts, schemas.ts, lib/schedule.ts, components/CampWizard/…}
│  │  ├─ today/
│  │  ├─ progress/
│  │  ├─ shadowing/
│  │  ├─ repeat-talk/
│  │  ├─ evaluation/  {pipeline.ts, persist.ts}
│  │  ├─ mistakes/
│  │  ├─ gamification/ {points.ts, levels.ts, streak.ts, shop.ts}
│  │  └─ notifications/
│  ├─ lib/
│  │  ├─ supabase/    {server.ts, client.ts, middleware.ts, admin.ts}
│  │  ├─ ai/          {models.ts, gemini.ts, providers/stt.ts, providers/pronunciation.ts, prompts/*.ts, schemas.ts}
│  │  ├─ audio/       {recorder.ts, vad.ts (pause detection), encode.ts, idb-queue.ts}
│  │  ├─ metrics/     {wpm.ts, pauses.ts, fillers.ts, lexical.ts, alignment.ts, mlr.ts, index.ts} + *.test.ts
│  │  ├─ date/        {tz.ts, camp-days.ts}
│  │  └─ utils.ts
│  ├─ stores/         {recorder-store.ts, shadow-timer-store.ts}
│  ├─ styles/tokens.css
│  ├─ types/          {database.ts (generated), domain.ts}
│  └─ middleware.ts   # auth guard
└─ tests/e2e/
```

## 4. Database schema (Postgres / Supabase)

All tables: `id uuid pk default gen_random_uuid()`, `created_at timestamptz default now()`, and `user_id uuid references auth.users on delete cascade` where user-owned. **RLS on every table** (`user_id = auth.uid()`); global catalog tables (videos with `user_id is null`, system categories, shop_items, quotes) are read-only for all authenticated users.

```mermaid
erDiagram
  profiles ||--|| user_stats : has
  profiles ||--o{ camps : creates
  camps ||--o{ camp_exercises : includes
  camps ||--o{ camp_goals : sets
  camps ||--o{ practice_sessions : contains
  practice_sessions ||--o{ recordings : has
  recordings ||--o{ metric_results : produces
  recordings ||--o{ mistake_occurrences : reveals
  mistakes ||--o{ mistake_occurrences : groups
  mistakes ||--o{ drill_attempts : practiced_by
  categories ||--o{ topics : has
  categories ||--o{ practice_sessions : used_in
  videos ||--o{ practice_sessions : used_in
  ai_clips ||--o{ practice_sessions : used_in
  profiles ||--o{ points_ledger : earns
  shop_items ||--o{ user_inventory : owned
  profiles ||--o{ notifications : receives
```

### 4.1 Tables

**profiles** — `id (= auth.users.id)`, `display_name`, `avatar_url`, `cefr_level text`, `timezone text default 'UTC'`, `daily_goal_minutes int default 15`, `reminder_time time`, `theme text default 'midnight'`, `filler_words text[]`, `long_pause_ms int default 1000`, `streak_min_minutes int default 5`, `notification_prefs jsonb`, `onboarded boolean`.

**user_stats** — `user_id pk`, `points_balance int`, `lifetime_points int`, `level int`, `current_streak int`, `longest_streak int`, `total_practice_days int`, `last_practice_date date` (local), `streak_freezes int`, `total_practice_seconds int`, `total_sessions int`, `camps_completed int`.

**camps** — `user_id`, `name`, `emoji`, `color`, `description`, `start_date date`, `end_date date`, `num_days int`, `practice_weekdays int[]` (0–6), `reminder_time time`, `status text check in ('draft','scheduled','active','completed','abandoned')`, `completed_at`.

**camp_exercises** — `camp_id`, `exercise_type text check in ('shadowing','repeat_talk', …)`, `settings jsonb` (validated by Zod per type, see §4.2), `order int`.

**camp_goals** — `camp_id`, `metric_key text`, `target numeric`, `direction text check in ('gte','lte')`, `achieved_at`.
*(tracked metrics = rows here; `target` nullable means "track without goal")*

**categories** — `user_id nullable` (null = system), `exercise_type`, `name`, `icon`, `color`, `is_custom bool`.
**topics** — `category_id`, `user_id nullable`, `prompt text`, `cefr_level`.

**videos** — `user_id nullable` (null = global library), `youtube_id`, `title`, `channel`, `thumbnail_url`, `duration_seconds`, `cefr_level`, `category`, `accent`, `transcript jsonb` (`[{start, end, text}]`).

**ai_clips** — `user_id`, `topic`, `cefr_level`, `voice`, `script text`, `audio_path`, `duration_seconds`, `word_timings jsonb`.

**practice_sessions** — `user_id`, `camp_id nullable`, `exercise_type`, `category_id nullable`, `topic text`, `video_id nullable`, `ai_clip_id nullable`, `pattern numeric[]` (repeat talk minutes, e.g. `{4,3,2}`), `started_at`, `ended_at`, `duration_seconds`, `local_date date` (user tz), `comfort_score smallint check 1–5`, `difficulty smallint`, `notes`, `status ('in_progress','processing','done','failed')`, `points_awarded int`.

**recordings** — `session_id`, `user_id`, `round_index int`, `target_seconds int`, `audio_path`, `duration_seconds numeric`, `mime_type`, `transcript text`, `words jsonb` (`[{w, start, end, conf}]`), `pauses jsonb` (`[{start, end}]` from client VAD), `analysis jsonb` (raw AI output), `status`.

**metric_results** — *long format so any metric can be charted generically.* `recording_id nullable`, `session_id`, `user_id`, `camp_id nullable`, `metric_key text`, `value numeric`, `local_date date`, `exercise_type`. Index `(user_id, metric_key, local_date)`.

**mistakes** — `user_id`, `type`, `key` (normalized, with pronunciation grouped by sound/stress pattern), `title`, `explanation`, `occurrences int`, `impact smallint (1-3)`, `archived_at timestamptz`, `pinned_next bool`, `last_seen_at`, `status`. Unique `(user_id, key)`.
**mistake_occurrences** — `mistake_id`, `recording_id`, `session_id`, `original text`, `correction text`, `context text`.
**lessons** — `user_id`, `local_date date` (unique per user/day), `source ('fix','growth')`, `mistake_id nullable`, `growth_key nullable`, `target_key`, `kind ('grammar_rule','chunk','pronunciation','fluency')`, `title`, `content jsonb`, `provider`, `status ('ready','in_progress','completed','skipped')`, `carried_from_date`, `duration_seconds`, `score`.
**lesson_reviews** — `user_id`, `lesson_id unique`, `mistake_id nullable`, `target_key`, `title`, `kind`, `step smallint (0-5)`, `due_date date`, `lapses int`, `status ('learning','learned','relapsed')`, `good_use_dates date[]`, `relapse_count int`, `learned_at`, `before_recording_id`, `after_recording_id`.
**lesson_attempts** — `lesson_id`, `user_id`, `review_id nullable`, `step ('try','practice','review','use')`, `item_id`, `item_prompt`, `audio_path`, `transcript`, `passed bool`, `score`, `feedback`, `improved_sentence`.
**lesson_focus_checks** — `user_id`, `lesson_id`, `recording_id` (unique pair), `session_id`, `target_key`, `local_date`, `correct_uses int`, `errors int`, `examples jsonb`.
**drill_attempts** — `mistake_id`, `user_id`, `item_prompt`, `audio_path`, `transcript`, `passed bool`, `feedback`.

**points_ledger** — `user_id`, `amount int` (+/−), `reason text` (`session_complete`, `goal_hit`, `purchase`, …), `ref_id uuid`.
**shop_items** — `slug`, `name`, `description`, `kind ('theme','powerup','ai_credit','cosmetic')`, `price int`, `payload jsonb`, `active bool`.
**user_inventory** — `user_id`, `item_id`, `quantity int`, `equipped bool`.
**ai_usage** — `user_id`, `local_date`, `kind ('tts','deep_report')`, `count` (daily free quota enforcement).

**notifications** — `user_id`, `type`, `title`, `body`, `link`, `read_at`.
**push_subscriptions** — `user_id`, `endpoint`, `p256dh`, `auth`.
**quotes** — `text`, `author`.

### 4.2 `camp_exercises.settings` (Zod)
```ts
ShadowingSettings = { dailyMinutes: number; levels: Cefr[]; categories: string[]; source: 'library'|'ai'|'both'; repetitionsPerClip: number }
RepeatTalkSettings = { pattern: number[]; categoryIds: string[]; sessionsPerDay: number; topicMode: 'random'|'pick'|'weekly'; prepSeconds: 0|30|60 }
```

### 4.3 Database functions / triggers
- `handle_new_user()` trigger → insert `profiles` + `user_stats`.
- `award_points(user_id, amount, reason, ref)` → ledger insert + update balance/lifetime/level atomically.
- `refresh_streak(user_id, local_date)` → called when a session finishes.
- pg_cron: hourly → `/api/cron/reminders`; daily (per tz handled in code) → `/api/cron/daily-rollover` (mark camps completed, consume streak freezes, reset streak if missed).

## 5. Key flows

### 5.1 Recording → evaluation pipeline
```mermaid
sequenceDiagram
  participant U as User
  participant B as Browser
  participant S as /api
  participant G as Gemini
  participant A as Azure (opt)
  participant D as DB
  U->>B: Record round
  B->>B: MediaRecorder + VAD (pauses, speaking time)
  B->>B: Save blob to IndexedDB
  B->>S: upload (audio + pauses json)
  S->>D: recordings row (status=processing) + Storage file
  S->>G: STT verbatim (keep fillers)
  G-->>S: transcript (+ words if available)
  par
    S->>G: Analysis prompt (grammar, structure, fillers, coherence, mistakes) JSON schema
    S->>A: Pronunciation assessment (if configured)
  end
  S->>S: compute metrics (src/lib/metrics, pure functions)
  S->>D: metric_results, mistakes, points, streak
  S-->>B: results
  B->>B: delete IndexedDB copy
```
- Use **structured output** (`responseMimeType: 'application/json'` + `responseSchema`) for analysis. Validate with Zod; retry once on parse failure.
- STT provider interface:
  ```ts
  interface SttProvider { transcribe(audio: Buffer, mime: string): Promise<{ text: string; words?: Word[] }> }
  interface PronunciationProvider { assess(audio: Buffer, mime: string, referenceText?: string): Promise<PronunciationResult> }
  ```
  Default `GeminiStt`; `DeepgramStt` if `DEEPGRAM_API_KEY` set. `AzurePronunciation` if `AZURE_SPEECH_KEY` set, else `GeminiPronunciationEstimate` (flagged as estimate in UI).

### 5.2 AI 1-minute shadowing voice
1. `POST /api/ai/script {topic, level, accent}` → Gemini text model writes script. Word budget by level: A1 ≈ 90, A2 ≈ 105, B1 ≈ 125, B2 ≈ 140, C1 ≈ 150, C2 ≈ 160 words (≈ 60 s). Vocabulary & grammar constrained to CEFR level.
2. `POST /api/ai/tts {script, voice, speed}` → Gemini TTS → audio stored in `ai-audio` bucket → `ai_clips` row.
3. Check & decrement `ai_usage` quota / shop credits before generating.

### 5.3 Streak update
On session `done`: if `duration ≥ streak_min_minutes` for that `local_date` (sum of sessions) and `last_practice_date ≠ local_date` → if `last_practice_date = local_date − 1` (or a freeze covers the gap) `current_streak += 1` else `current_streak = 1`; `total_practice_days += 1`; update longest; milestone check.

### 5.4 Today's tasks generation
`features/today/lib/tasks.ts`: for each active camp whose `practice_weekdays` includes today → one task per exercise (from settings) → mark done by matching today's `practice_sessions` (same camp, type, and meeting minutes/rounds).

## 6. Environment variables (`.env.example`)
See the root `.env.example` file.

## 7. Security
- Supabase RLS everywhere; service-role key only in server code (`lib/supabase/admin.ts`), never in client bundles.
- Storage buckets `recordings` and `ai-audio` are **private**; serve via signed URLs (1 h).
- Rate-limit AI routes per user (simple DB counter).
- Validate all inputs with Zod; size-limit uploads (25 MB).
- Cron routes require `Authorization: Bearer CRON_SECRET`.
