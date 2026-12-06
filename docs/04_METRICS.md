# SpeakCamp — Evaluation Metrics

Framework: speaking research measures **CAF — Complexity, Accuracy, Fluency** (+ pronunciation and affect). SpeakCamp tracks all of them.
Each metric has a stable `metric_key` (used in `metric_results` and `camp_goals`), a unit, a "better" direction, and a pure function in `src/lib/metrics/` with unit tests.

---

## 1. Inputs available per recording

| Input | Source |
|---|---|
| `audioDurationSec` | MediaRecorder |
| `pauses[]` `{start,end}` | **Client VAD** (`lib/audio/vad.ts`): RMS energy per 20 ms frame, adaptive noise floor (median of first 500 ms + margin), silence ≥ 250 ms = pause. Leading/trailing silence trimmed. |
| `transcript` (verbatim, fillers kept) | STT provider |
| `words[]` `{w,start,end}` | Deepgram (if configured); otherwise estimated by distributing words across speech segments |
| `analysis` JSON | Gemini analysis prompt (grammar errors, sentence classification, filler classification, coherence, mistakes) |
| `pronunciation` | Azure Pronunciation Assessment or Gemini estimate |
| `comfort` | User self-rating |

Word counting: tokenize on whitespace/punctuation, **exclude fillers** (um/uh/er/ah/hmm) from `wordCount` but count them separately. Contractions = 1 word.

---

## 2. Core metrics (user-requested)

| # | Metric | `metric_key` | Formula / method | Unit | Better |
|---|---|---|---|---|---|
| 1 | **Words per minute** | `wpm` | `wordCount / (audioDurationSec_trimmed / 60)` | WPM | ↑ (target band 120–160 for fluent conversation) |
| 2 | **Long pauses** | `long_pauses` | count of internal pauses with duration ≥ `profiles.long_pause_ms` (default **1000 ms**, user-adjustable 700–3000) | count | ↓ |
| 2b | Long pauses per minute | `long_pauses_per_min` | `long_pauses / speakingMinutes` (normalizes across round lengths — **use this in charts**) | /min | ↓ |
| 3 | **Filler words** | `fillers` | count of fillers in verbatim transcript. Default list: *um, uh, er, ah, hmm, like, you know, I mean, so, basically, actually, literally, kind of, sort of, well, right, okay*. Ambiguous words (*like, so, well, right, actually*) are counted **only when Gemini classifies them as fillers** in context. User can edit list. | count | ↓ |
| 3b | Fillers per minute | `fillers_per_min` | `fillers / durationMin` (**chart default**) | /min | ↓ |
| 3c | Filler ratio | `filler_ratio` | `fillers / (wordCount + fillers) × 100` | % | ↓ |
| 4 | **Comfort score** | `comfort` | self-check after every session, 1–5 (😣 Very uncomfortable → 😄 Very comfortable) | 1–5 | ↑ |
| 5 | **Sentence structure** | `structure_score` | Gemini classifies each sentence: simple / compound / complex / compound-complex / fragment / run-on. Score 0–100 = 40 × variety (distinct types used ÷ 4, capped 1) + 30 × (1 − (fragments+run-ons)/sentences) + 30 × length appropriateness (mean sentence length 10–20 words → 1, linear falloff). Also store `avg_sentence_length`, `complex_sentence_ratio`. | 0–100 | ↑ |
| 6 | **Pronunciation** | `pron_score` | Azure: `PronScore` (combines accuracy, fluency, completeness, prosody). Also store `pron_accuracy`, `pron_fluency`, `pron_prosody`. Mispronounced words (accuracy < 60) → mistakes. Without Azure: Gemini audio estimate 0–100 flagged `estimate=true`. | 0–100 | ↑ |
| 7 | **Grammar** | `grammar_score` | Gemini returns errors `[{original, correction, category, explanation}]`. `errors_per_100w = errors / wordCount × 100`. Score = `max(0, 100 − 8 × errors_per_100w)`. Also store `grammar_errors`, `error_free_clause_ratio`. Categories: tense, subject-verb agreement, articles, prepositions, plurals, word order, pronouns, verb form, conditionals, comparatives, collocation. | 0–100 | ↑ |

---

## 3. Extended metrics (add all we can)

### Fluency
| Metric | Key | Formula | Better |
|---|---|---|---|
| Articulation rate | `articulation_rate` | `wordCount / (speakingTimeSec / 60)` — speed excluding pauses | ↑ |
| Phonation time ratio | `phonation_ratio` | `speakingTimeSec / durationSec × 100` | ↑ |
| Mean length of run | `mlr` | mean number of words between pauses ≥ 250 ms | ↑ |
| Mean pause duration | `mean_pause_ms` | mean of internal pauses ≥ 250 ms | ↓ |
| Total pause time | `pause_time_ratio` | `Σ pauses / duration × 100` | ↓ |
| Self-corrections / repetitions | `repairs_per_min` | Gemini-detected false starts, repeated words, reformulations ÷ minutes | ↓ |

### Complexity / vocabulary
| Metric | Key | Formula | Better |
|---|---|---|---|
| Lexical diversity (MATTR) | `lexical_diversity` | Moving-average type-token ratio, window 50 words (fallback TTR if < 50 words) × 100 | ↑ |
| Vocabulary level | `vocab_level` | Gemini/word-list estimate of % words at B2+ ; also a CEFR label | ↑ |
| Words per clause | `words_per_clause` | from Gemini clause segmentation | ↑ (to ~10) |

### Content
| Metric | Key | Formula | Better |
|---|---|---|---|
| Coherence | `coherence_score` | Gemini rubric 0–100: logical order, linking words, topic relevance | ↑ |
| Linking words used | `linkers_count` | count of discourse markers (however, because, first, on the other hand…) | ↑ |

### Affect
| Metric | Key | Notes |
|---|---|---|
| Comfort | `comfort` | (core) |
| Perceived difficulty | `difficulty` | 1–5 self rating (shadowing) |

---

## 4. Repeat Talk specific (4/3/2)

Computed per session across rounds (`r1` = first round, `rN` = last):

| Metric | Key | Formula | Meaning |
|---|---|---|---|
| Fluency gain | `rt_wpm_gain` | `(wpm_rN − wpm_r1) / wpm_r1 × 100` | the core 4/3/2 effect — speed up as time shrinks |
| Pause reduction | `rt_pause_reduction` | `(lpm_r1 − lpm_rN) / lpm_r1 × 100` (lpm = long pauses/min) | ↑ better |
| Filler reduction | `rt_filler_reduction` | same on fillers/min | ↑ better |
| Content retention | `rt_content_retention` | Gemini: % of idea units from round 1 still present in last round | ↑ (say the same, faster) |
| Category retest delta | — | compare this session vs previous session in same category/topic (shown on category page) | |

---

## 5. Shadowing specific (research-based)

Shadowing research evaluates two families: **tracking accuracy** (how faithfully you reproduce the model) and **prosody** (rhythm, stress, intonation), plus fluency and holistic ratings. SpeakCamp implements:

| Metric | Key | Method | Phase |
|---|---|---|---|
| Shadowing time | `shadow_minutes` | active timer minutes per day/session | P0 |
| Repetitions | `shadow_reps` | loops of the same clip/segment | P0 |
| **Word accuracy rate** | `shadow_accuracy` | align user transcript to reference transcript (Levenshtein on word tokens) → `1 − WER` = `(N − S − D − I)/N × 100` | P1 |
| Completeness | `shadow_completeness` | `% reference words produced` (matches ÷ N) | P1 |
| Pace match | `shadow_pace_match` | `100 − |userWPM − refWPM| / refWPM × 100` | P1 |
| Lag | `shadow_lag_ms` | mean delay between reference word start and the matching user word start (needs word timestamps; Deepgram) | P2 |
| Pronunciation | `pron_score` | Azure **with reference text** (scripted mode) for accuracy/prosody/completeness | P1 |
| Prosody similarity | `shadow_prosody` | Azure prosody score; later: pitch (F0) contour DTW between model and learner | P2 |
| Difficulty / comfort | `difficulty`, `comfort` | self ratings | P0 |

Reference transcripts: AI clips have the exact script; library videos use the transcript stored in `videos.transcript` (user-pasted or provided). If no transcript, only time/reps/pronunciation(unscripted) are recorded.

---

## 6. Gemini analysis output schema (JSON)

```json
{
  "sentences": [{ "text": "", "type": "simple|compound|complex|compound_complex|fragment|run_on", "clauses": 1 }],
  "grammarErrors": [{ "original": "", "correction": "", "category": "", "explanation": "" }],
  "fillers": [{ "word": "", "index": 0 }],
  "repairs": [{ "text": "", "kind": "false_start|repetition|reformulation" }],
  "linkers": [""],
  "vocabulary": { "b2PlusRatio": 0.0, "cefrEstimate": "B1" },
  "coherence": { "score": 0, "comment": "" },
  "contentIdeas": [""],
  "mistakes": [{ "type": "grammar|pronunciation|filler|structure|vocabulary", "key": "grammar:subject_verb_agreement", "title": "", "original": "", "correction": "" }],
  "feedback": { "strengths": ["", "", ""], "improvements": ["", "", ""], "tip": "" },
  "focusCheck": [{ "targetKey": "", "correctUses": [{ "text": "" }], "errors": [{ "original": "", "correction": "" }] }]
}
```
Prompt rules: transcript is **verbatim**; never "fix" the transcript; be strict but kind; use normalized snake_case mistake keys from a fixed list so mistakes group correctly. For Repeat Talk and Free Talk recordings with active Daily Lesson targets, `focusCheck` rides in the same analysis call and counts clean spontaneous uses vs. slips to drive 3-day free-speech graduation to **Learned**.

---

## 7. Display rules
- Charts show the **per-minute** variants for pauses and fillers (fair across 2-min and 4-min rounds).
- Delta badges are **direction-aware** (↓ fillers = green).
- Daily aggregation: average for scores/rates, sum for minutes/counts.
- Personal best = best value respecting direction.
- Every chart has an ⓘ tooltip with the definition from this file.
