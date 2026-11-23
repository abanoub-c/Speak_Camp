# ⛺ SpeakCamp

An English-speaking practice app: create **camps**, practice **Shadowing** and **Repeat Talk (4/3/2)**, get automatic **evaluation** (WPM, pauses, fillers, grammar, structure, pronunciation, comfort), and track your **progress** with streaks, points, levels and a shop.

## 📁 What's in this folder

| File | Purpose |
|---|---|
| [GEMINI.md](./GEMINI.md) | **System prompt for the AI agent** (rules, stack, workflow, your UI decisions) |
| [AGENTS.md](./AGENTS.md) | Pointer to GEMINI.md for other agents |
| [docs/01_PRD.md](./docs/01_PRD.md) | All features + acceptance criteria |
| [docs/02_DESIGN_SYSTEM.md](./docs/02_DESIGN_SYSTEM.md) | Colors, fonts, components, page layouts |
| [docs/03_ARCHITECTURE.md](./docs/03_ARCHITECTURE.md) | Tech stack, folders, database, AI pipeline |
| [docs/04_METRICS.md](./docs/04_METRICS.md) | Every evaluation metric with formulas |
| [docs/05_ROADMAP.md](./docs/05_ROADMAP.md) | 12 build phases as checkboxes (agent's task list) |
| [docs/mockups/app-preview.html](./docs/mockups/app-preview.html) | **Open in your browser** to see Today + Progress pages |
| [.env.example](./.env.example) | API keys you will need |

## 🚀 How to start building with the agent

### 1. Prepare (one time, ~15 min)
1. Install **Node.js 20+** and **pnpm** (`npm i -g pnpm`).
2. Create a free **Supabase** project → copy URL, anon key, service-role key.
3. Get a **Gemini API key** at https://aistudio.google.com/apikey.
4. (Optional later) Azure Speech key for better pronunciation scoring.

### 2. First message to the agent
Copy-paste this:

```
Read GEMINI.md completely, then read every file in /docs in order
(01_PRD, 02_DESIGN_SYSTEM, 03_ARCHITECTURE, 04_METRICS, 05_ROADMAP)
and open docs/mockups/app-preview.html as the visual reference.
Summarize the project in 5 bullet points so I know you understood,
then start Phase 0 of the roadmap. Stop at the end of Phase 0 and show me.
```

### 3. Every next session
```
Re-read GEMINI.md, check docs/05_ROADMAP.md, continue with the next unchecked task.
```

### 4. Your job as the owner
- At the end of each phase: run `pnpm dev`, test the demo described in the roadmap, give feedback.
- When you change your mind about a feature, **edit the docs first** (PRD / Design System), then tell the agent "docs updated — apply the change".
