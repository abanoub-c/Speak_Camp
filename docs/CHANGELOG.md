# Changelog

All notable changes are recorded here by the agent (one line per completed roadmap task).

## Unreleased
- docs: project specification created (PRD, design system, architecture, metrics, roadmap, mockup)
- chore(foundation): initialize Next.js 15, React 19, strict TypeScript, pnpm, ESLint, Prettier, and project scripts
- feat(design): add Tailwind v4 token system (`midnight` + `daybreak` themes) and Google Fonts (Space Grotesk, Inter, JetBrains Mono)
- feat(ui): build token-styled shadcn/ui base components (Button, Card, Badge, Input, Tabs, Dialog, Sheet, Tooltip, Skeleton, Sonner Toast)
- feat(shell): implement responsive App Shell (desktop Sidebar, mobile BottomNav, Topbar with chips) and placeholder routes
- feat(design): add dev-only `/design` living style guide showcasing tokens and interactive components
- test(foundation): configure Vitest unit tests and Playwright E2E smoke tests with passing suites
- feat(supabase): add Supabase client/server/middleware/admin helpers and typed Database/domain definitions
- feat(db): add `0001_init.sql` migration for `profiles`, `user_stats`, `handle_new_user` trigger, and RLS policies
- feat(auth): implement email + Google login/signup, password reset, PKCE/OTP callbacks, and Next.js auth middleware guard
- feat(onboarding): build 4-step onboarding wizard (name, CEFR level, daily goal, auto-detected timezone & reminder)
- feat(time): add timezone-aware date/greeting utilities in `src/lib/date/tz.ts` with unit tests and wire into Topbar
- feat(profile): build Profile & Settings page (stats summary, timezone, theme skin switcher, filler list editor, long-pause threshold, account actions)
- feat(db): add `0002_camps.sql` migration for `camps`, `camp_exercises`, and `camp_goals` with RLS policies, indexes, and regenerated TypeScript types
- feat(camps): add camp constants, metric catalog, and Zod validation schemas for camps and per-exercise settings with unit tests
- feat(time): implement `src/lib/date/camp-days.ts` for days ↔ date-range math, weekday filtering, "Day X of N" progress, status resolution, and DayGrid builder (+ tests)
- feat(camps): build 5-step Camp creation/edit wizard with live summary sidebar (`/camps/new` and `/camps/[campId]/edit`)
- feat(camps): build Camps list page with Active/Scheduled/Completed/All tabs, `ProgressRing` camp cards, and empty/loading/error states
- feat(camps): build Camp detail page with header `ProgressRing`, `DayGrid` calendar, exercise settings, tracked goals, and edit/pause/end/duplicate/delete actions
- feat(db): add `0003_quotes.sql` migration with read-only RLS and 24 seeded speaking motivation quotes
- feat(today): implement deterministic daily quote rotation (`quotes.ts`) and active-camp task generator (`tasks.ts`) with unit tests
- feat(today): build `StreakCard` (5/12 hero with total practice days inside) and `QuoteCard` (7/12 with refresh & Read it aloud modal)
- feat(today): build `CurrentCampCard` (with `ProgressRing` and empty state), `TodayTasksCard`, `QuickStartGrid`, `LevelProgressStrip`, and `/today` loading/error states (zero charts)
- feat(db): add `0004_recording_evaluation.sql` migration for `practice_sessions`, `recordings`, `metric_results`, RLS policies, covering FK indexes, and private `recordings` storage bucket
- feat(audio): implement 20 ms RMS Web Audio VAD (`lib/audio/vad.ts`), IndexedDB offline upload queue (`lib/audio/idb-queue.ts`), Zustand `recorder-store`, and token-styled `<Recorder>` component (+ unit tests)
- feat(metrics): implement all core and extended CAF formulas in `src/lib/metrics/*` (`wpm`, `pauses`, `mlr`, `fillers`, `grammar`, `structure`, `lexical`, `alignment`, and aggregator) with unit tests
- feat(ai): build multi-LLM evaluation layer (`src/lib/ai/*`) supporting Google Gemini and Groq (Whisper + Llama 70B) with manual switching and automatic quota/429 failover (+ schema & quota tests)
- feat(evaluation): add `POST /api/recordings/upload`, staged `POST`/`GET /api/analyze/[recordingId]` pipeline, and server actions/queries with 1-hour signed audio URLs
- feat(sessions): build `<AudioPlayer>`, `<TranscriptView>` (fillers, pauses, grammar popovers, pronunciation, repairs), `<ComfortPicker>`, `/sessions/[sessionId]` results page, `/practice/free-talk` 1-minute studio, and live QuoteCard Read-Aloud recording
- feat(db): add `0005_repeat_talk.sql` migration for `categories`, `topics`, `retest_of_session_id`, RLS policies, covering FK indexes, and 14 categories × 10 seeded prompts (140 topics)
- feat(metrics): add Repeat Talk fluency gain, pause/filler reduction, AI + fallback content retention (`rt_content_retention`), side-by-side retest comparator, and multi-round persistence guard (+ unit tests)
- feat(ui): build `<RoundStepper>`, `<Countdown>` (draining ring, warning/danger tokens, optional chime), `<ResultsTable>`, and Recharts `<MetricChart>` (token-driven with live theme sync)
- feat(repeat-talk): build `/repeat-talk` home page with 14+ category tabs, custom category/topic creation, 4/3/2 · 3/2/1 · 4/3/2/1 · 2/1.5/1 · custom pattern picker, and camp task prefill
- feat(repeat-talk): build full-focus `/repeat-talk/session/[sessionId]` mode with topic setup, prep timer + scratchpad, live waveform/VAD, Web Speech API live captions preview, break screens, and background round evaluation
- feat(repeat-talk): upgrade `/sessions/[sessionId]` with `<ResultsTable>`, RT fluency gains, content retention breakdown, and `<RetestComparisonCard>`
- feat(repeat-talk): build `/repeat-talk/[categoryId]` category page with inline round audio playback, 3-per-row trend charts, **Retest myself** side-by-side comparison, and camp DayGrid/ProgressRing task completion linking
- feat(db): add `0006_shadowing.sql` migration for `videos`, `ai_clips`, `ai_usage`, RLS policies, covering FK indexes, and private `ai-audio` storage bucket (zero invented YouTube IDs)
- feat(shadowing): add PCM→WAV encoder (`lib/audio/wav.ts`), YouTube URL/SRT/VTT/transcript parser (`youtube.ts`), proportional AI clip word-timing builder (`word-timings.ts`), and Zod schemas (+ unit tests)
- feat(shadowing): build `/shadowing` library with CEFR A1–C2 tabs, category/search/practiced filters, `<VideoCard>`, camp task progress strip, and oEmbed-powered **Add Video** dialog
- feat(shadowing): build sticky `<ShadowTimer>` + Zustand `shadow-timer-store`, 15-second autosave + `sendBeacon` leave protection (`/api/shadowing/autosave`), and Comfort/Difficulty finish dialog
- feat(shadowing): build official IFrame API `<YouTubePlayer>` (speed `0.5×–1.25×`, A–B loop, line repeat) and `/shadowing/video/[videoId]` synced transcript player page
- feat(shadowing): wire optional mic recording (`<ShadowingRecorderPanel>`) into `/api/recordings/upload`, server alignment evaluation (`shadow_accuracy`, `shadow_completeness`, `shadow_pace_match`), and `/sessions/[sessionId]` Shadowing Summary
- feat(shadowing): build AI 1-minute voice studio (`/shadowing/ai`), `/api/ai/script`, `/api/ai/tts` (Gemini TTS + WAV + private `ai-audio` + 3/day quota), and word-highlighted `<AiClipPlayer>`
