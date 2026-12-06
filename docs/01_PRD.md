# SpeakCamp — Product Requirements (PRD)

**Version:** 1.0 · **Owner:** Abanob · **Platform:** Responsive web app + installable PWA (desktop & mobile)

---

## 1. Vision

> *"Go to speaking camp every day."*
> SpeakCamp turns English speaking practice into focused, measurable **camps**. You choose what to practice and what to measure, the app records and evaluates you, shows your progress over time, and rewards consistency.

### Target user
An intermediate English learner (A2–C1) who wants to improve **speaking fluency, pronunciation and accuracy** through deliberate daily practice and wants to *see* proof of progress.

### Core loop
```mermaid
flowchart LR
  A["Create / join a Camp"] --> B["Today: see today's practice"]
  B --> C["Practice: Shadowing / Repeat Talk"]
  C --> D["Automatic evaluation + self comfort score"]
  D --> E["Points, streak, level up"]
  E --> F["Progress charts + Fix Your Mistakes"]
  F --> B
```

---

## 2. Information architecture (sitemap)

```mermaid
flowchart TD
  Auth["Login / Sign up"] --> Today
  subgraph App
    Today["Today (home)"]
    Progress["Progress (charts)"]
    Camps["Camps"] --> CampNew["New Camp wizard"]
    Camps --> CampDetail["Camp detail"]
    Shadowing["Shadowing"] --> Library["Video library A1–C2"]
    Shadowing --> Player["Video shadowing player + timer"]
    Shadowing --> AIVoice["AI 1-minute voice"]
    Repeat["Repeat Talk"] --> Category["Category tab: history + retest"]
    Repeat --> Session["Repeat Talk session 4/3/2"]
    Learn["Daily Lesson (/learn)"] --> LessonRun["5-step Lesson Runner"]
    Learn --> Patterns["Detected Patterns & Extra Practice"]
    History["History"]
    Shop["Shop"]
    Profile["Profile & Settings"]
    Notif["Notifications"]
  end
```

**Navigation (sidebar desktop / bottom bar mobile):** Today · Practice (Daily Lesson, Shadowing, Repeat Talk) · Level Test · Progress · Camps · History · Shop · Profile. Bell icon (notifications) + points/level chip in the top bar.

---

## 3. Features

Priority: **P0** = MVP, **P1** = next, **P2** = later.

### 3.1 Authentication & Profile (P0)
- Sign up / login with **email + password** and **Google**. Password reset. Session persists.
- Onboarding (first login, 4 steps): name → current level (A1–C2 self-assessment) → daily goal minutes (5/10/15/20/30) → timezone (auto-detected, editable) + reminder time.
- Profile page: avatar, display name, level, timezone, daily goal, reminder time, equipped theme, stats summary (level, lifetime points, longest streak, total practice days, total minutes), filler word list editor, long-pause threshold, delete account / export data (JSON).

**Acceptance:** a new user can sign up, finish onboarding and land on Today in < 1 minute.

### 3.2 Time & Date awareness (P0)
- Top bar greeting by local time ("Good morning, Abanob") + full date ("Monday, 23 November 2026").
- All "today", streak and camp-day calculations use the **user's timezone**.
- Camp shows **"Day X of N"** and **days remaining**; Today page shows what is due *today*.
- Relative times in history ("2 hours ago", "yesterday").

### 3.3 Today page (P0) — practice only, NO charts
Layout (see Design System §7.1 and the mockup):
1. **Greeting + date**.
2. **Row: Streak card (big) + Daily quote card.**
   - Streak card: 🔥 **huge streak number** ("12 days"), small "Longest: 21", and **Total practice days** (e.g. "48 total practice days") as a secondary number in the same card.
   - Quote card: motivational English quote, author, "new quote" button; doubles as a micro-practice ("Read it aloud" → quick pronunciation check, P1).
3. **Current camp card**: camp name, **circular progress ring** (% of days completed), "Day 9 of 30", today's checklist status.
4. **Today's practice checklist**: tasks generated from the active camp(s), e.g. "Shadowing — 15 min (A2)", "Repeat Talk 4/3/2 — Travel". Each task has a **Start** button and a done state.
5. **Quick start** buttons: Shadowing · Repeat Talk · Fix a mistake.
6. Small points/level progress strip.

If no camp exists: friendly empty state + "Create your first camp" CTA + free practice buttons.

### 3.4 Progress page (P0) — formerly "Dashboard"
1. **KPI row** (single numbers): Camps completed (`0` — never `0/N`), Total practice minutes, Total sessions, Current level.
2. **Current camp section**: camp name + **circular progress ring** + **progress line** (timeline from start date to end date with today marker and completed days dots). Shows the **most recent active camp**; if several are active, a dropdown switcher.
3. **Charts grid — max 3 per row** (1 per row on mobile, 2 on tablet, 3 on desktop). Every chart is an **interactive `<MetricChart>`** (hover tooltip, 7d / 30d / Camp / All range toggle, goal reference line, personal best marker, trend arrow with % change). Default charts:
   - Words per minute · Long pauses · Filler words (per minute) · Comfort score · Grammar score · Pronunciation score · Sentence structure score · Shadowing minutes / day · Repeat Talk fluency gain
4. **Goals panel**: each metric goal with current value, target, and status (on track / behind / achieved).
5. Activity heatmap (calendar of practice days, P1).

**Removed concepts:** chapters, "x/4" counters, static metric cards.

### 3.5 Camps (P0)
A **Camp** is a time-boxed practice program. Unlimited camps; multiple can be active.

**Create Camp wizard (5 steps):**
1. **Basics** — name, emoji/cover color, description/intention.
2. **Duration** — number of days **and/or** date range (pick start date + days → end date auto; or pick both dates → days auto). Optional practice weekdays (e.g. skip Fridays). Reminder time.
3. **Exercises** — pick one or more: Shadowing, Repeat Talk (extensible list for future types: Read Aloud, Free Talk, Picture Description).
4. **Exercise settings** —
   - *Shadowing:* daily minutes target, CEFR level(s), categories, source (library / AI voice / both), repetitions per clip.
   - *Repeat Talk:* pattern (4/3/2, 3/2/1, 4/3/2/1, 2/1.5/1, custom list of minutes), categories, sessions per day, topic mode (random / pick / same topic all week), prep time (0/30/60 s).
5. **Metrics & goals** — choose metrics to track (checklist from `docs/04_METRICS.md`) and set an optional **goal** for each (target value + direction, e.g. WPM ≥ 130, fillers ≤ 2/min, comfort ≥ 4). Review & create.

**Camp detail page:** header (name, dates, status badge, ring), day grid (each day: done / partial / missed / future), today's tasks, per-camp charts (same `<MetricChart>`), goals status, edit (settings), pause, end early, duplicate camp.

**Statuses:** `draft`, `scheduled`, `active`, `completed`, `abandoned`. A camp becomes `completed` automatically after its end date; completion summary screen with before/after comparison (first 3 days vs last 3 days of each metric) and bonus points.

**History:** all past camps and every session are saved forever and browsable (History page with filters by camp, exercise, date, category).

### 3.6 Shadowing (P0 library + timer, P1 AI voice, P1 scoring)
- **Library** grouped by CEFR level tabs **A1 · A2 · B1 · B2 · C1 · C2**, plus category filter (Daily life, Travel, Business, Tech, Storytelling, News, Movies/TV, Podcasts). Cards: thumbnail, title, duration, level badge, accent (US/UK/AU…), "practiced" check.
- Videos are **streamed in-app** via the **YouTube IFrame Player API** (embedded player). Admin/user "Add video" form: URL → auto fetch title/thumbnail/duration (oEmbed), choose level/category/accent, optional transcript.
- **Player page:** video, transcript panel (if available, auto-scroll, click line to seek), controls: speed (0.5–1.25×), loop A-B segment, repeat sentence, **shadowing timer** (start/pause/reset; auto-starts with playback option; time saved to the session even if the user leaves — autosave every 15 s).
- **Record while shadowing** (optional mic toggle) → evaluation: Shadowing accuracy, completeness, pace match, pronunciation (see Metrics §3).
- **AI 1-minute voice (P1):** choose **topic** (preset or free text) + **CEFR level** + accent/voice + speed → Gemini writes a ~1-minute script at that level → Gemini TTS generates audio → player with transcript highlighting + loop + timer. Generated clips are saved to "My AI clips". Daily free quota (3/day), more via shop credits.
- End of session: comfort score (1–5), difficulty rating, notes → points.

### 3.7 Repeat Talk (P0)
Technique based on Nation's **4/3/2** fluency activity: speak about the same topic multiple times with decreasing time, aiming to say the same content faster and smoother.
- **Patterns:** 4/3/2 (default), 3/2/1, 4/3/2/1, 2/1.5/1, custom (any list of durations in minutes).
- **Category tabs:** many built-in categories (Self & Family, Daily Routine, Work & Career, Travel, Food, Technology, Hobbies, Opinions & Debates, Storytelling, Job Interview, Education, Health, Movies & Books, Future Plans) each with topic prompts; **user can create custom categories and topics**.
- **Category page:** list of past attempts (date, pattern, topic, key metrics), audio playback of every recording, metric trend charts for that category, and a **"Retest myself"** button (same topic or a new one) to compare against the previous attempt side by side.
- **Session flow:**
  1. Pick category → topic (random / choose / write own) → optional prep timer.
  2. Round 1 (e.g. 4:00): big countdown, live waveform, live captions (browser speech recognition preview), stop early allowed.
  3. Short break screen → Round 2 (3:00) → Round 3 (2:00)…
  4. Processing screen → **Results:** per-round metrics table + round-to-round deltas (WPM ↑, pauses ↓, fillers ↓), full transcript with highlights (fillers in amber, long pauses as ⏸ markers, grammar errors underlined with corrections on hover, mispronounced words in red), comfort self-score, AI feedback summary (3 strengths, 3 improvements), and "Add to Fix Your Mistakes".
- **Good STT:** final transcript from server STT (Gemini verbatim mode, or Deepgram if configured) — fillers must be preserved (verbatim), not cleaned.

### 3.8 Evaluation (P0 core, P1 pronunciation provider)
Runs on every recording. Full definitions in `docs/04_METRICS.md`. Core metrics:
Words per minute · Long pauses · Filler words · Comfort score (1–5 self check) · Sentence structure · Pronunciation · Grammar — plus extended: articulation rate, mean length of run, pause ratio, lexical diversity, vocabulary level, self-corrections, coherence/topic relevance, and shadowing-specific metrics.

### 3.9 Daily Lesson (formerly Fix Your Mistakes — Phase 12)
- Instead of listing every detected slip, SpeakCamp turns mistake data + metric avoidance signals into **one focused ~6-minute Daily Lesson per day** (`/learn`, plus a card on Today).
- **Clean pattern grouping:** Grammar errors are deduplicated per recording; pronunciation errors group by sound/stress category (e.g. `/v/ vs /b/`, primary word stress) rather than spawning one card per word; one-time slips are filtered out (`≥ 3` occurrences across `≥ 2` distinct sessions required); unseen patterns auto-archive after 30 days.
- **Daily selection:** `priority = impact × frequency × readiness × recency × relapseBoost` (intelligibility impact weighted 1–3; 3-day cooldown; pinned patterns win; unfinished lessons carry over once). ~70% of lessons fix recurring patterns and ~30% teach high-value growth skills/chunks (linkers, complex clauses, pause bridges, filler swaps, collocations) matched to CEFR readiness.
- **5-step focus-mode runner (`/learn/lesson/[lessonId]`):**
  1. **Notice** — Learner's own sentence + audio clip.
  2. **Try** — Self-correct aloud with a hint before seeing the answer.
  3. **Learn** — 1–2 line plain rule or reusable chunk + 3 examples (+ Pronunciation Word Coach for sound lessons).
  4. **Practice** — 5 spoken items **interleaved** with up to 2 due spaced-repetition reviews (1 / 3 / 7 / 14 / 30 days).
  5. **Use it** — 60-second spontaneous free talk requiring the target.
- **Free-speech graduation ("Learned"):** Normal Repeat Talk and Free Talk evaluations check up to 3 active focus targets inside the same AI analysis call and show a concise **Today's focus check** card at the top of Session Results. A target graduates to **Learned** (+30 pts) once used cleanly in free speech on **3 different local days** (with before/after audio on `/learn`). Relapses (≥ 2 errors after Learned) automatically re-enter spaced review.
- **Detected Patterns & Extra Practice (`/learn/patterns`):** Qualified patterns shown by default (toggle for slips/archived), with "Make next lesson", "Not a mistake" soft-archive, and optional extra-practice drill studio (`/learn/patterns/[mistakeId]`). Old `/fix-mistakes` URLs redirect permanently to `/learn`.

### 3.10 Goals (P0)
- Goals are set **per metric per camp** (also optional global goals in profile).
- Each goal: metric, target, direction (≥ / ≤), optional deadline. Shown as a reference line on charts and in the Goals panel. Achieving a goal → notification + points.

### 3.11 Streak (P0)
- A day counts when the user completes **≥ 1 session totaling ≥ 5 minutes** (configurable) in their local day.
- Current streak, longest streak, total practice days.
- **Streak freeze** (shop item) auto-protects one missed day.
- Milestones: 3, 7, 14, 30, 50, 100, 365 days → badge + bonus points + celebration animation.

### 3.12 Points, Levels & Shop (P1)
- **Points** earned (see table). `lifetime_points` drives **level**; `balance` is spendable in the shop.

| Action | Points |
|---|---|
| Complete a session | +10 |
| Each practice minute (cap 60/day) | +1 |
| Finish all of today's camp tasks | +25 |
| Hit a metric goal | +15 |
| New personal best on a metric | +20 |
| Streak milestone (7/30/100) | +50 / +200 / +500 |
| Complete a camp | +200 |
| Complete today's Daily Lesson | +10 |
| Graduate a lesson to Learned (3 clean days) | +30 |

- **Level curve:** points needed for level *L → L+1* = `100 + 50 × (L − 1)`. Titles (camp theme): 1–4 Camper · 5–9 Scout · 10–14 Trailblazer · 15–19 Ranger · 20–29 Guide · 30+ Summit Master. Level-up modal with confetti.
- **Shop:** 
  - *Skins/themes:* Daybreak (free light), Midnight Campfire (free dark, default), Forest, Ocean, Sakura, Neon Night, Desert Sun.
  - *Power-ups:* Streak Freeze, Double Points (24 h).
  - *AI features:* AI voice credits (+5 generations), Deep Feedback Report (detailed AI coaching on one session), AI Topic Pack (custom topic generation for a category), AI Conversation Partner trial (P2).
  - *Cosmetics:* avatar frames, profile badges, celebration effects.
- Purchases are recorded in the points ledger; inventory shows owned items; equip/unequip themes.

### 3.13 Notifications (P1)
- **In-app** notification center (bell) + **Web Push** (opt-in) + optional email digest (P2).
- Types: daily practice reminder (at user's reminder time), streak at risk (2 h before local midnight if not practiced), camp starts tomorrow / camp ends in 3 days / camp completed, goal achieved, level up, new personal best, weekly summary (Sunday).
- Settings: toggle each type, quiet hours.

---

## 4. Non-functional requirements
- **Performance:** Today page LCP < 2.0 s; analysis of a 2-min recording returns in < 20 s (show staged progress: Uploading → Transcribing → Analyzing → Done).
- **Privacy:** recordings are private (Supabase Storage, signed URLs, RLS). User can delete any recording or all data.
- **Reliability:** recordings are kept locally (IndexedDB) until upload succeeds; never lose a recording.
- **Accessibility:** WCAG 2.1 AA.
- **Browsers:** latest Chrome, Edge, Safari, Firefox; mic recording via MediaRecorder (webm/opus, mp4 fallback for Safari).

## 5. Out of scope (for now)
Native mobile apps, social features/leaderboards, teacher accounts, payments with real money.
