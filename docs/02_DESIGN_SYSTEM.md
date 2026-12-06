# SpeakCamp — Design System

> Theme concept: **"Campfire at night."** Calm, focused dark surfaces (the night), warm **ember orange** energy for streaks and action (the fire), and **trail green** for progress and success.
> Feeling: motivating, clean, data-rich but never cluttered.

---

## 1. Principles

1. **Practice first.** The fastest path from opening the app to speaking is ≤ 2 taps.
2. **Numbers are heroes.** Key numbers (streak, WPM, camp %) are big, bold and readable from a distance.
3. **One accent per meaning.** Each metric has its own color, used consistently in charts, badges and highlights.
4. **Calm surfaces, warm actions.** Neutral backgrounds; color is reserved for meaning and calls-to-action.
5. **Progress is always visible.** Rings, lines and deltas everywhere the user might wonder "am I improving?".
6. **Token-driven.** Every color/radius/shadow is a CSS variable so shop **skins** can re-theme the whole app.

---

## 2. Color tokens

All components use semantic tokens. Themes override them under `[data-theme="<name>"]` on `<html>`.

### 2.1 Default theme — `midnight` (dark, default)

| Token | Value | Use |
|---|---|---|
| `--bg` | `#0B0F1A` | App background |
| `--bg-subtle` | `#0F1424` | Sidebar, page sections |
| `--surface` | `#151B2E` | Cards |
| `--surface-2` | `#1C2440` | Raised elements, inputs, hover |
| `--border` | `#26304F` | Card borders, dividers |
| `--text` | `#F3F5FB` | Primary text |
| `--text-muted` | `#9AA3BF` | Secondary text |
| `--text-faint` | `#5F6987` | Hints, axis labels |
| `--primary` | `#FF7A45` | **Ember** — main CTA, streak, active nav |
| `--primary-hover` | `#FF8F61` | |
| `--primary-fg` | `#1A0E08` | Text on primary |
| `--primary-soft` | `rgba(255,122,69,.14)` | Soft backgrounds |
| `--accent` | `#3DDC97` | **Trail** — progress, success, rings |
| `--accent-soft` | `rgba(61,220,151,.14)` | |
| `--warning` | `#FFC24B` | |
| `--danger` | `#FF5C7A` | |
| `--info` | `#5AA9FF` | |
| `--ring-track` | `#232B47` | Background of progress rings/bars |
| `--focus` | `#FFB38F` | Focus ring |

### 2.2 Light theme — `daybreak` (free)

| Token | Value |
|---|---|
| `--bg` | `#FAF7F2` |
| `--bg-subtle` | `#F3EEE6` |
| `--surface` | `#FFFFFF` |
| `--surface-2` | `#F6F2EC` |
| `--border` | `#E7E0D5` |
| `--text` | `#1B1F2A` |
| `--text-muted` | `#5D6475` |
| `--text-faint` | `#9CA1AE` |
| `--primary` | `#F0612E` |
| `--accent` | `#16A36B` |
| `--ring-track` | `#ECE6DC` |

### 2.3 Metric colors (same in every theme, slightly brightened in dark)

| Metric | Token | Dark | Light |
|---|---|---|---|
| Words per minute | `--m-wpm` | `#5AA9FF` | `#2F7FE0` |
| Long pauses | `--m-pauses` | `#A58BFF` | `#7457E8` |
| Filler words | `--m-fillers` | `#FFC24B` | `#D99A0B` |
| Comfort score | `--m-comfort` | `#FF7EB6` | `#E0478B` |
| Grammar | `--m-grammar` | `#3DDC97` | `#16A36B` |
| Pronunciation | `--m-pron` | `#3FD0E0` | `#0E9FB0` |
| Sentence structure | `--m-structure` | `#C3E86A` | `#7FA81E` |
| Shadowing minutes | `--m-shadow` | `#FF9F6B` | `#E9733A` |
| Lexical diversity | `--m-lexical` | `#F59BFF` | `#B44CC4` |

### 2.4 CEFR level colors

`A1 #7BD389` · `A2 #3DDC97` · `B1 #5AA9FF` · `B2 #7C83FF` · `C1 #C17BFF` · `C2 #FF7EB6` — badges use a 14% tinted background + full color text.

### 2.5 Shop skins (token overrides)
`forest` (deep green bg, moss accent), `ocean` (navy/teal), `sakura` (soft pink light theme), `neon-night` (black bg, cyan/magenta), `desert-sun` (sand light theme, terracotta primary). Each skin only overrides §2.1 tokens — never component code.

---

## 3. Typography

| Role | Font | Notes |
|---|---|---|
| Display / numbers | **Space Grotesk** (600–700) | Streak number, KPIs, ring %, chart headline values. `font-variant-numeric: tabular-nums` |
| UI / body | **Inter** (400–600) | Everything else |
| Mono | **JetBrains Mono** | Timers, transcripts timestamps |

Load with `next/font/google`.

| Token | Size / line-height | Weight | Use |
|---|---|---|---|
| `display-2xl` | 96 / 96 | 700 | **Streak number** |
| `display-xl` | 64 / 68 | 700 | Countdown timer |
| `display-lg` | 44 / 48 | 700 | KPI numbers, ring center |
| `h1` | 30 / 36 | 700 | Page title |
| `h2` | 22 / 28 | 600 | Section title |
| `h3` | 17 / 24 | 600 | Card title |
| `body` | 15 / 24 | 400 | Default |
| `small` | 13 / 20 | 500 | Meta, labels |
| `caption` | 12 / 16 | 500 | Axis labels, badges (uppercase + 0.06em tracking for overlines) |

---

## 4. Spacing, radius, elevation, motion

- **Spacing scale (4-pt):** 4, 8, 12, 16, 20, 24, 32, 40, 48, 64.
- Card padding: 20 (mobile) / 24 (desktop). Grid gap: 16 (mobile) / 24 (desktop).
- **Radius:** `--radius-sm 8px` (badges, inputs) · `--radius-md 12px` (buttons) · `--radius-lg 18px` (cards) · `--radius-xl 24px` (hero cards) · `full` (pills, rings).
- **Elevation (dark):** cards use border + subtle inner highlight `inset 0 1px 0 rgba(255,255,255,.04)`; modals `0 24px 60px rgba(0,0,0,.45)`. Light theme: `0 1px 2px rgba(20,20,40,.06), 0 8px 24px rgba(20,20,40,.06)`.
- **Glow (hero only):** streak card gets a radial ember gradient `radial-gradient(120% 120% at 0% 0%, var(--primary-soft), transparent 60%)`.
- **Motion:** durations 150 ms (hover), 250 ms (enter), 600 ms (rings/number count-up). Easing `cubic-bezier(.2,.8,.2,1)`. Number count-up on first view. Confetti only on level-up, camp complete, streak milestone. Respect `prefers-reduced-motion` (disable count-up, confetti, pulses).

---

## 5. Layout

- **Desktop (≥ 1024px):** left sidebar 248px (collapsible to 72px icons), top bar 64px (greeting/date left; points chip, level chip, bell, avatar right). Content max-width 1280px, centered.
- **Tablet (640–1023px):** collapsed icon sidebar.
- **Mobile (< 640px):** bottom tab bar (Today · Practice · Progress · Camps · More), top bar 56px.
- **12-column grid** on desktop.

### Chart grid rule (user requirement)
```
desktop  : grid-cols-3   ← NEVER 4
tablet   : grid-cols-2
mobile   : grid-cols-1
min chart height: 260px (desktop), 220px (mobile)
```

---

## 6. Components

All built on shadcn/ui primitives, restyled with tokens. Location: `src/components/`.

### 6.1 Core
- **Button** — variants: `primary` (ember), `secondary` (surface-2), `ghost`, `outline`, `danger`; sizes `sm 32`, `md 40`, `lg 48`, `xl 56` (practice CTAs). Icon-left support. Loading spinner state.
- **Card** — `surface`, border, `radius-lg`; slots: header (title + optional action), body, footer. Variant `hero` (radius-xl, glow).
- **Badge** — `level` (CEFR colors), `status` (camp status), `metric` (metric color), `delta` (green ↑ / red ↓ with arrow, meaning-aware: for fillers/pauses ↓ is green).
- **Input / Select / Textarea / Slider / Switch / Checkbox / DatePicker / RangePicker / Tabs / Dialog / Sheet / Tooltip / Toast (sonner) / Skeleton / EmptyState**.

### 6.2 Data display
- **`<StatNumber>`** — big number + label + optional delta badge + optional sublabel. Count-up animation.
- **`<StreakCard>`** — *hero card.* Left: flame icon (animated flicker) + **streak number in `display-2xl`** + "day streak". Under it a divider, then **Total practice days** (`display-lg`-ish 36px) and "Longest streak" (small). Streak at-risk state: flame gray + "Practice today to keep your streak" text. Must be visually dominant vs. quote card (streak card spans 5/12, quote 7/12 on desktop; both same height).
- **`<QuoteCard>`** — large italic quote (20px), author, refresh icon button, "Read aloud" button.
- **`<ProgressRing>`** — SVG ring; props `value 0–100`, `size (sm 64 / md 120 / lg 168)`, `stroke`, `color` (default `--accent`), center slot (big % + label "Day 9 / 30"). Animated stroke-dashoffset.
- **`<CampProgressLine>`** — horizontal timeline: start date label ← track with day dots (done = accent, partial = warning, missed = danger 40%, future = ring-track) → end date label; "Today" marker pin. Scrollable on mobile.
- **`<MetricChart>`** — **the single chart component for the whole app** (Recharts):
  - Header: metric name + colored dot, headline value (latest or average) in `display-lg`, delta badge vs. previous period, info tooltip (metric definition).
  - Range toggle: `7D · 30D · Camp · All`.
  - Body: smooth area chart (gradient fill from metric color 35% → 0%), 2px line, dots on hover, **goal reference line** (dashed, labelled "Goal 130"), **personal best** marker (star).
  - Tooltip: date, value with unit, session type, link "Open session".
  - Variants: `area` (default), `bar` (minutes/day, fillers/session), `scale` (1–5 comfort, y-axis fixed 1–5).
  - Empty state: "Practice to see your WPM trend" + ghost skeleton line.
- **`<GoalRow>`** — metric dot, name, current → target, mini progress bar, status chip.
- **`<DayGrid>`** — camp calendar squares.
- **`<Heatmap>`** — GitHub-style yearly practice calendar.

### 6.3 Practice components
- **`<Recorder>`** — mic permission flow, record/stop/pause, live waveform (canvas), elapsed time (mono), input level meter, auto-saves blob to IndexedDB.
- **`<Countdown>`** — huge `display-xl` mono digits, circular ring around it that drains, color shifts to warning at last 30 s, danger last 10 s, beep option.
- **`<RoundStepper>`** — pills `4:00 → 3:00 → 2:00` with current round highlighted.
- **`<ShadowTimer>`** — compact sticky timer chip (▶ ⏸ ↺ + `12:34`), also shows today's total vs target.
- **`<TranscriptView>`** — words with highlight layers: filler (amber bg), long pause marker `⏸ 1.8s` (violet chip), grammar error (red wavy underline + popover correction), mispronounced (red text + score), self-correction (strikethrough faint). Legend toggle chips.
- **`<VideoCard>`**, **`<YouTubePlayer>`** (IFrame API wrapper with speed, A-B loop, seek events), **`<AudioPlayer>`** (waveform, speed, loop).
- **`<ComfortPicker>`** — 5 large emoji buttons 😣 😕 😐 🙂 😄 with labels 1–5.
- **`<ResultsTable>`** — rounds as columns, metrics as rows, deltas between rounds.
- **`<TodayLessonCard>`** — Today page card (between Current Camp and Today's Tasks) showing today's 6-minute Daily Lesson, source badge (`From your mistakes` / `New skill`), due-review pill, and Start/Continue/Review CTA (lazy-loaded with skeleton; zero charts).
- **`<LessonStepper>`** — 5 numbered progress pills (`1 Notice · 2 Try · 3 Learn · 4 Practice · 5 Use it`) for the focus-mode Daily Lesson runner.
- **`<TodayFocusResult>`** — compact focus-check banner at the top of Session Results showing clean-use count (`X / Y clean`), `X/3 clean days` graduation progress, and expandable verbatim examples.

### 6.4 Gamification
- **`<PointsChip>`** (coin icon + balance), **`<LevelChip>`** (level number in small ring showing progress to next level), **`<LevelUpModal>`**, **`<ShopItemCard>`** (preview, price, owned/equipped state), **`<ThemePreview>`** (mini app mock in theme colors), **`<BadgeMedal>`**.

---

## 7. Page layouts (wireframes)

### 7.1 Today (practice only — **no charts**)
```
┌──────────────────────────────────────────────────────────────────────┐
│ Good evening, Abanob                       [🪙 340] [Lv 4] [🔔] [👤] │
│ Monday, 23 November 2026                                             │
├───────────────────────────┬──────────────────────────────────────────┤
│ 🔥                        │  "The more you speak, the less you fear  │
│   12                      │   speaking."                             │
│   day streak              │                       — Unknown   [↻] [🎤]│
│ ───────────────           │                                          │
│ 48 total practice days    │                                          │
│ Longest streak 21         │                                          │
├───────────────────────────┴──────────────────────────────────────────┤
│ CURRENT CAMP                                                         │
│  ( 30% )  Fluency Sprint · Day 9 of 30 · 21 days left   [Open camp] │
│  ring                                                                │
├──────────────────────────────────────────────────────────────────────┤
│ TODAY'S PRACTICE                                       1 of 3 done   │
│ ✅ Shadowing · 15 min · A2                                           │
│ ○  Repeat Talk 4/3/2 · Travel                              [Start ▶] │
│ ○  Fix a mistake · Subject–verb agreement                  [Start ▶] │
├──────────────────────────────────────────────────────────────────────┤
│ QUICK START   [🎧 Shadowing]  [🔁 Repeat Talk]  [🛠 Fix mistakes]    │
└──────────────────────────────────────────────────────────────────────┘
```
Desktop: streak card `col-span-5`, quote `col-span-7`. Mobile: streak card first (full width), quote below.

### 7.2 Progress (formerly Dashboard)
```
┌──────────────────────────────────────────────────────────────────────┐
│ Progress                                   Range: [7D 30D Camp All] │
├────────────────┬────────────────┬────────────────┬───────────────────┤
│ Camps completed│ Practice mins  │ Sessions       │ Level             │
│      0         │     612        │    57          │   4  (Camper)     │
├────────────────┴────────────────┴────────────────┴───────────────────┤
│ CURRENT CAMP: Fluency Sprint                         [switch camp ▾] │
│ ( 30% )  ●●●●●●●●○─────────────────────────────────  Dec 23         │
│  ring    Nov 15            ▲ today                                   │
├──────────────────────┬──────────────────────┬────────────────────────┤
│ Words per minute     │ Long pauses          │ Filler words / min     │
│ 118 ↑ 9%   [chart]   │ 6 ↓ 22%   [chart]    │ 3.1 ↓ 15%  [chart]     │
├──────────────────────┼──────────────────────┼────────────────────────┤
│ Comfort score        │ Grammar              │ Pronunciation          │
├──────────────────────┼──────────────────────┼────────────────────────┤
│ Sentence structure   │ Shadowing min/day    │ Repeat Talk gain       │
├──────────────────────┴──────────────────────┴────────────────────────┤
│ GOALS   WPM ≥ 130  ███████░░ 118   on track …                         │
└──────────────────────────────────────────────────────────────────────┘
```
KPI row may be 4 small stat tiles (these are numbers, not charts). **Charts are always 3 per row max.**

### 7.3 Repeat Talk session
Full-focus mode (sidebar hidden): topic at top, `<RoundStepper>`, giant `<Countdown>` with ring, waveform, live captions (faint), buttons **Stop round** / **Pause**. Between rounds: "Round 1 done — 112 WPM. Now say it again in 3 minutes!"

### 7.4 Shadowing player
Two-column desktop: video (16:9) left 8/12, transcript right 4/12; sticky `<ShadowTimer>` top-right; controls under video (speed, loop A-B, mic toggle). Mobile: video top, timer sticky, transcript below.

### 7.5 Camp wizard
Centered 720px card, step indicator (1 Basics · 2 Duration · 3 Exercises · 4 Settings · 5 Metrics & Goals), Back/Next footer, live summary sidebar on desktop.

---

## 8. Iconography & illustration
- **lucide-react**, 20px default, 1.75 stroke.
- Key icons: Flame (streak), Tent (camp), Headphones (shadowing), Repeat (repeat talk), Wrench (fix mistakes), LineChart (progress), Store (shop), Coins (points), Trophy (goals), Bell, Mic.
- Empty-state illustrations: simple line art campsite scenes in token colors (SVG).

## 9. Voice & copy
- Friendly coach, short sentences, encouraging, never shaming. "You missed yesterday — let's restart the fire 🔥" not "You lost your streak".
- Units always shown: `118 WPM`, `3.1 / min`, `6 pauses`, `4.2 / 5`.

## 10. Implementation notes
- Define tokens in `src/styles/tokens.css`; map into Tailwind v4 `@theme` in `src/app/globals.css` (`--color-primary: var(--primary)` etc.).
- Theme switching: `next-themes` with `attribute="data-theme"`; equipped skin stored in `profiles.theme`.
- Charts read colors from CSS variables (`getComputedStyle`) so skins apply automatically.
