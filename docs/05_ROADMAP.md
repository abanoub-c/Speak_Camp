# SpeakCamp — Build Roadmap

> The agent works **top to bottom**. Tick `[x]` when a task meets the Definition of Done (GEMINI.md §8).
> Stop at the end of each phase and report to the user.

---

## Phase 0 — Foundation
- [x] Init Next.js 15 + TS strict + pnpm + ESLint + Prettier; scripts `dev, lint, typecheck, test, e2e, db:types`
- [x] Tailwind v4 + `src/styles/tokens.css` (midnight + daybreak themes) mapped to `@theme`; fonts (Space Grotesk, Inter, JetBrains Mono)
- [x] shadcn/ui init + base components restyled with tokens (Button, Card, Badge, Input, Tabs, Dialog, Sheet, Tooltip, Skeleton, Toast)
- [x] App shell: Sidebar (desktop), BottomNav (mobile), Topbar (greeting + date placeholder, points chip, level chip, bell, avatar)
- [x] `/design` dev-only page showcasing every token and component (living style guide)
- [x] Vitest + Playwright configured with one passing test each
- [x] `docs/CHANGELOG.md` created
- **Demo:** empty shell navigates between placeholder pages in both themes.

## Phase 1 — Auth, Profile, Time
- [x] Supabase project connection (ask user for keys), `lib/supabase/{server,client,middleware}`
- [x] Migration `0001_init.sql`: profiles, user_stats, `handle_new_user` trigger; RLS
- [x] Login / signup (email + Google), password reset, auth middleware guard
- [x] Onboarding (name, level, daily goal, timezone auto-detect, reminder time)
- [x] `lib/date/tz.ts`: `getLocalToday(tz)`, greeting by hour, formatters (+ tests)
- [x] Profile page (edit fields, theme switch free themes, filler list, long-pause threshold)
- **Demo:** sign up → onboarding → Today shell shows "Good evening, <name>" + correct local date.

## Phase 2 — Camps
- [x] Migration: camps, camp_exercises, camp_goals; RLS
- [x] Zod schemas for camp + per-exercise settings
- [x] `lib/date/camp-days.ts`: days ↔ date-range calc, weekday filter, "Day X of N", status by date (+ tests)
- [x] Camp wizard (5 steps) with live summary
- [x] Camps list (tabs: Active · Scheduled · Completed · All), camp cards with ring
- [x] Camp detail page (header + ring, DayGrid, settings, goals, edit/pause/end/duplicate)
- **Demo:** create a 30-day camp with Shadowing + Repeat Talk, metrics & goals; see it listed and detailed.

## Phase 3 — Today page
- [x] `StreakCard` (big streak number + total practice days in same card) + `QuoteCard` side by side (5/12 + 7/12)
- [x] Quotes seed + daily rotation
- [x] `ProgressRing` + Current camp card (most recent active camp)
- [x] Today's tasks generator (`features/today/lib/tasks.ts`) + checklist UI with Start buttons
- [x] Quick start buttons; empty state without camps
- [x] **No charts on Today**
- **Demo:** Today shows streak hero, quote, camp ring, today's tasks.

## Phase 4 — Recording & Evaluation core
- [x] `Recorder` component + `recorder-store` (MediaRecorder, webm/mp4 fallback, waveform, level meter)
- [x] `lib/audio/vad.ts` pause detection (+ tests with synthetic signals)
- [x] `lib/audio/idb-queue.ts` offline-safe upload queue
- [x] Migration: practice_sessions, recordings, metric_results; private `recordings` bucket + policies
- [x] `/api/recordings/upload`
- [x] `lib/ai/models.ts`, `gemini.ts`, STT provider (Gemini verbatim), analysis prompt + JSON schema + Zod
- [x] `lib/metrics/*` all core + extended formulas from `04_METRICS.md` (+ unit tests for each)
- [x] `/api/analyze/[recordingId]` pipeline with staged status
- [x] `TranscriptView` with highlight layers + legend
- [x] Session results page `/sessions/[id]` + `ComfortPicker`
- **Demo:** record 1 minute of free talk → see transcript with fillers/pauses/grammar highlights and all metrics.

## Phase 5 — Repeat Talk
- [x] Migration: categories, topics; seed 14 categories × ≥ 10 topics
- [x] Repeat Talk home: category tabs, create custom category/topic
- [x] Session focus mode: topic picker, prep timer, `RoundStepper`, `Countdown`, live captions preview (Web Speech API where available), break screens
- [x] Patterns: 4/3/2, 3/2/1, 4/3/2/1, 2/1.5/1, custom
- [x] Results: `ResultsTable` per round + RT metrics (gain, pause/filler reduction, content retention) + AI feedback
- [x] Category page: history list with audio playback, category charts, **Retest myself** with side-by-side comparison
- [x] Link sessions to camp tasks (marks task done)
- **Demo:** full 4/3/2 session about "Travel", results, then retest.

## Phase 6 — Shadowing
- [x] Migration: videos, ai_clips, ai_usage; `ai-audio` bucket
- [x] Library page: CEFR tabs A1–C2, category filter, search, practiced checkmarks
- [x] "Add video" form (YouTube URL → oEmbed metadata, level, category, accent, transcript paste). **Never invent video IDs.**
- [x] `YouTubePlayer` (IFrame API): speed, A-B loop, sentence repeat, transcript sync
- [x] `ShadowTimer` (sticky, autosave every 15 s, counts toward camp daily minutes)
- [x] Optional mic recording while shadowing → shadowing metrics (accuracy, completeness, pace match)
- [x] AI 1-minute voice: topic + level + voice → script → TTS → player with highlighted transcript; daily quota
- **Demo:** shadow a video for 10 minutes with the timer; generate an AI B1 clip about "Job interviews" and shadow it.

## Phase 7 — Progress page
- [x] `MetricChart` (area/bar/scale variants, range toggle, goal line, PB star, delta, tooltip, empty state)
- [x] KPI row: Camps completed (**single number**), practice minutes, sessions, level
- [x] Current camp section: `ProgressRing` + `CampProgressLine` + camp switcher (**no chapters**)
- [x] Charts grid **max 3 per row**: WPM, long pauses/min, fillers/min, comfort, grammar, pronunciation, structure, shadowing min/day, RT fluency gain
- [x] Goals panel; Heatmap
- [x] Camp detail reuses `MetricChart` scoped to camp
- **Demo:** after several sessions, Progress shows interactive charts with goals.

## Phase 8 — Streak, Points, Levels, Shop
- [x] Migration: points_ledger, shop_items, user_inventory; `award_points` + `refresh_streak` SQL functions
- [x] Streak logic (tz-aware, min minutes, freezes, milestones) (+ tests)
- [x] Points rules engine (`features/gamification/points.ts`) wired into session completion, goals, PBs, camp completion
- [x] Level curve + titles + `LevelUpModal` (confetti, reduced-motion safe)
- [x] Shop page (themes with live `ThemePreview`, power-ups, AI credits, cosmetics), purchase flow, inventory, equip theme
- [x] Additional skins: forest, ocean, sakura, neon-night, desert-sun
- **Demo:** earn points, level up, buy and equip a skin, buy a streak freeze.

## Phase 9 — Fix Your Mistakes
- [x] Migration: mistakes, mistake_occurrences, drill_attempts
- [x] Mistake extraction & grouping from analysis
- [x] Fix Mistakes page: ranked problems (frequency × recency), filters by type
- [x] Drill page: explanation, examples, user's past errors, 5–10 AI-generated spoken drill items evaluated by AI
- [x] Mastery logic + points
- **Demo:** pick "Subject–verb agreement", complete drill, see status move to practicing/mastered.

## Phase 10 — Notifications & PWA
- [x] Migration: notifications, push_subscriptions
- [x] In-app notification center + bell badge
- [x] PWA manifest, service worker, install prompt
- [x] Web Push opt-in + VAPID; cron routes (reminders, streak-at-risk, camp events, weekly summary)
- [x] Notification preferences + quiet hours
- **Demo:** receive a push reminder at the configured time.

## Phase 11 — Polish & Ship
- [x] Pronunciation via Azure provider (if key) with scripted mode for shadowing
- [x] History page with filters; data export (JSON) + delete account
- [x] Camp completion summary (before/after comparison)
- [x] Accessibility audit, Lighthouse ≥ 90, e2e smoke tests for main flows
- [x] Deploy to Vercel; README deploy section

## Phase 12 — Daily Lesson (replaces Fix Your Mistakes)
- [x] Migration `0013_daily_lessons.sql` (`lessons`, `lesson_reviews`, `lesson_attempts`, `lesson_focus_checks`, `session_id` backfill, impact/archive/pin columns, `lesson` session & points reasons) + types
- [x] Data cleanup: deduplicate grammar occurrences, group pronunciation by sound/stress pattern, add AI/Azure `sound` classification, and intelligibility `impact.ts` (+ unit tests)
- [x] Pure Daily Lesson engine: `patterns.ts`, `growth.ts` + 20+ item `growth-catalog.ts`, `selection.ts` (70/30 cadence, cooldown, pin), `srs.ts` (1/3/7/14/30d), `graduation.ts` (3 clean free-speech days), `carry-over.ts` (+ unit tests)
- [x] AI Daily Lesson generator (Gemini/Groq failover + offline catalog fallback) + `ensureTodayLessonAction`, `skipTodayLessonAction`, `completeLessonAction`, `pinPatternAsNextAction`, `rebuildPatternsAction`
- [x] Shared `spoken-attempt.ts` pipeline + `POST /api/lessons/[lessonId]/attempt` (+ refactor `/api/mistakes/[mistakeId]/evaluate-drill`)
- [x] Full-focus 5-step Lesson Runner UI (`/learn/lesson/[lessonId]`): Notice → Try → Learn → Practice + interleaved due reviews → 60s Use it → Done (+10 pts)
- [x] `/learn` hub (Today's lesson, due reviews, My Learned list with before/after audio, Coming up next), `/learn/patterns`, Extra practice page, permanent redirects from `/fix-mistakes`, and nav rename to Daily Lesson
- [x] `TodayLessonCard` on Today (lazy generation, no charts) + QuickStartGrid update
- [x] Focus checks inside Repeat Talk / Free Talk analysis pipeline + `lesson_focus_checks` + 3-day graduation (+30 pts) + `<TodayFocusResult>` in Session Results + retire legacy drill mastery
- [x] Docs (PRD, Design System, Architecture, Metrics, Roadmap, Changelog) + Playwright smoke updates
- **Demo:** open Today → start Today's Lesson → complete 5 steps → do a Repeat Talk session → see "Today's focus check" at the top of results → prove skill across 3 days to graduate into My Learned list.
