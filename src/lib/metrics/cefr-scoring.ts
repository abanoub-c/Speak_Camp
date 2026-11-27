import type { CefrLevel } from "@/types/domain";

/**
 * Pure deterministic CEFR Speaking Proficiency Scoring Engine.
 *
 * Maps SpeakCamp's objective acoustic + text CAF metrics and structured task rubrics onto:
 * - A unified 0–100 Speaking Proficiency Score
 * - CEFR band (A1–C2), sub-band (`B2-`, `B2`, `B2+`), exact % progress inside the band,
 *   and exact numeric points needed to reach the next CEFR band
 * - World standard equivalents (IELTS Speaking 1.0–9.0, TOEFL iBT Speaking 0–30,
 *   Pearson GSE 10–90, Cambridge English Scale 80–230)
 * - 6 weighted skill pillars + Weakest-Link Guardrail
 * - Metric-by-metric comparison against international CEFR speaking benchmarks
 */

export type LevelTestSkillKey =
  | "fluency"
  | "pronunciation"
  | "grammar"
  | "vocabulary"
  | "coherence"
  | "listening";

export type CefrSubBand =
  | "A1-"
  | "A1"
  | "A1+"
  | "A2-"
  | "A2"
  | "A2+"
  | "B1-"
  | "B1"
  | "B1+"
  | "B2-"
  | "B2"
  | "B2+"
  | "C1-"
  | "C1"
  | "C1+"
  | "C2"
  | "C2+";

export interface CefrBandDefinition {
  level: CefrLevel;
  label: string;
  minScore: number;
  /** Inclusive upper bound in integer display terms; next band starts at `nextBandStart`. */
  maxScore: number;
  nextBandStart: number | null;
  nextLevel: Exclude<CefrLevel, "A1"> | null;
  ieltsMin: number;
  ieltsMax: number;
  toeflMin: number;
  toeflMax: number;
  gseMin: number;
  gseMax: number;
  cambridgeMin: number;
  cambridgeMax: number;
}

export const CEFR_BAND_DEFINITIONS: readonly CefrBandDefinition[] = [
  {
    level: "A1",
    label: "Beginner",
    minScore: 0,
    maxScore: 19,
    nextBandStart: 20,
    nextLevel: "A2",
    ieltsMin: 1.0,
    ieltsMax: 3.0,
    toeflMin: 0,
    toeflMax: 8,
    gseMin: 22,
    gseMax: 29,
    cambridgeMin: 80,
    cambridgeMax: 119,
  },
  {
    level: "A2",
    label: "Elementary",
    minScore: 20,
    maxScore: 39,
    nextBandStart: 40,
    nextLevel: "B1",
    ieltsMin: 3.5,
    ieltsMax: 4.5,
    toeflMin: 9,
    toeflMax: 13,
    gseMin: 30,
    gseMax: 42,
    cambridgeMin: 120,
    cambridgeMax: 139,
  },
  {
    level: "B1",
    label: "Intermediate",
    minScore: 40,
    maxScore: 59,
    nextBandStart: 60,
    nextLevel: "B2",
    ieltsMin: 5.0,
    ieltsMax: 5.5,
    toeflMin: 14,
    toeflMax: 18,
    gseMin: 43,
    gseMax: 58,
    cambridgeMin: 140,
    cambridgeMax: 159,
  },
  {
    level: "B2",
    label: "Upper Intermediate",
    minScore: 60,
    maxScore: 79,
    nextBandStart: 80,
    nextLevel: "C1",
    ieltsMin: 6.0,
    ieltsMax: 6.5,
    toeflMin: 19,
    toeflMax: 24,
    gseMin: 59,
    gseMax: 75,
    cambridgeMin: 160,
    cambridgeMax: 179,
  },
  {
    level: "C1",
    label: "Advanced",
    minScore: 80,
    maxScore: 92,
    nextBandStart: 93,
    nextLevel: "C2",
    ieltsMin: 7.0,
    ieltsMax: 8.0,
    toeflMin: 25,
    toeflMax: 28,
    gseMin: 76,
    gseMax: 84,
    cambridgeMin: 180,
    cambridgeMax: 199,
  },
  {
    level: "C2",
    label: "Mastery",
    minScore: 93,
    maxScore: 100,
    nextBandStart: null,
    nextLevel: null,
    ieltsMin: 8.5,
    ieltsMax: 9.0,
    toeflMin: 29,
    toeflMax: 30,
    gseMin: 85,
    gseMax: 90,
    cambridgeMin: 200,
    cambridgeMax: 230,
  },
] as const;

export const CEFR_BAND_MAP: Record<CefrLevel, CefrBandDefinition> = {
  A1: CEFR_BAND_DEFINITIONS[0]!,
  A2: CEFR_BAND_DEFINITIONS[1]!,
  B1: CEFR_BAND_DEFINITIONS[2]!,
  B2: CEFR_BAND_DEFINITIONS[3]!,
  C1: CEFR_BAND_DEFINITIONS[4]!,
  C2: CEFR_BAND_DEFINITIONS[5]!,
};

export interface CefrBandPlacement {
  score: number;
  cefrLevel: CefrLevel;
  subLevel: CefrSubBand;
  tierLabel: "Low" | "Solid" | "High";
  bandProgressPct: number;
  pointsToNextLevel: number;
  nextCefrLevel: Exclude<CefrLevel, "A1"> | null;
}

export interface WorldStandardEquivalents {
  cefr: CefrLevel;
  cefrSubLevel: CefrSubBand;
  ielts: number;
  toefl: number;
  gse: number;
  cambridge: number;
}

export interface SkillPillarScore {
  key: LevelTestSkillKey;
  label: string;
  weight: number;
  score: number;
  cefrLevel: CefrLevel;
  subLevel: CefrSubBand;
  bandProgressPct: number;
  pointsToNextLevel: number;
  nextCefrLevel: Exclude<CefrLevel, "A1"> | null;
  isBottleneck: boolean;
}

export type BenchmarkMetricKey =
  | "wpm"
  | "long_pauses_per_min"
  | "fillers_per_min"
  | "mlr"
  | "grammar_score"
  | "structure_score"
  | "pron_score"
  | "lexical_diversity"
  | "vocab_level"
  | "coherence_score";

export type BenchmarkStatus = "exceeds_next" | "meets_current" | "approaching_next" | "below_current";

export interface MetricBenchmarkRow {
  metricKey: BenchmarkMetricKey;
  label: string;
  unit: string;
  direction: "gte" | "lte";
  userValue: number;
  normalizedScore: number;
  achievedCefr: CefrLevel;
  currentBandTargetLabel: string;
  nextBandTargetLabel: string | null;
  status: BenchmarkStatus;
}

export interface LevelTestEvidenceInput {
  /** Spontaneous speaking metrics aggregated across Quick-Fire, Long Turn, and Summarize. */
  spontaneous: {
    wpm: number;
    longPausesPerMin: number;
    fillersPerMin: number;
    mlr: number;
    phonationRatio: number;
    repairsPerMin: number;
    grammarScore: number;
    errorFreeClauseRatio: number;
    structureScore: number;
    complexSentenceRatio: number;
    pronScore: number;
    pronAccuracy: number;
    pronProsody: number;
    lexicalDiversity: number;
    vocabLevel: number;
    coherenceScore: number;
    linkersPerMin: number;
    /** Optional LLM-assessed lexical precision & range (0–100). */
    aiLexicalScore?: number | null;
    /** Optional LLM-assessed task completion / bullet coverage (0–100). */
    aiTaskCompletionScore?: number | null;
    /** Total spoken words across spontaneous parts (used to guard against tiny transcripts). */
    totalWords: number;
  };
  /** Part 1 — Read Aloud scripted evidence (optional if skipped). */
  readAloud?: {
    pronScore: number;
    pronAccuracy: number;
    pronProsody: number;
    wordAccuracy: number;
    completeness: number;
  } | null;
  /** Part 2 — Listen & Repeat (Elicited Imitation) accuracy per sentence target level. */
  listenRepeat?: {
    overallAccuracy: number;
    b2PlusAccuracy: number | null;
    pronScore: number;
    completedCount: number;
  } | null;
  /** Part 3 — Quick-Fire question relevance (0–100). */
  quickFire?: {
    relevanceScore: number;
    completedCount: number;
  } | null;
  /** Part 5 — Listen & Summarize integrated comprehension & paraphrasing (optional in quick mode). */
  listenSummarize?: {
    contentRetentionScore: number;
    paraphraseScore: number;
    coherenceScore: number;
  } | null;
}

export interface ComputedLevelTestResult {
  overallScore: number;
  rawWeightedScore: number;
  guardrailApplied: boolean;
  bottleneckSkillKey: LevelTestSkillKey | null;
  placement: CefrBandPlacement;
  equivalents: WorldStandardEquivalents;
  skills: Record<LevelTestSkillKey, SkillPillarScore>;
  skillList: SkillPillarScore[];
  metricBenchmarks: MetricBenchmarkRow[];
  /** Weakest 1–2 skills sorted by lowest score first. */
  priorityFocusSkills: LevelTestSkillKey[];
  /** Recommended SpeakCamp metric keys to pre-fill a next-level Camp. */
  recommendedCampMetrics: string[];
}

export const SKILL_WEIGHTS: Record<LevelTestSkillKey, number> = {
  fluency: 0.2,
  pronunciation: 0.2,
  grammar: 0.2,
  vocabulary: 0.15,
  coherence: 0.15,
  listening: 0.1,
};

export const SKILL_LABELS: Record<LevelTestSkillKey, string> = {
  fluency: "Fluency & Pace",
  pronunciation: "Pronunciation & Clarity",
  grammar: "Grammar & Structure",
  vocabulary: "Vocabulary & Range",
  coherence: "Coherence & Delivery",
  listening: "Listening & Processing",
};

const CORE_GUARDRAIL_SKILLS: readonly LevelTestSkillKey[] = [
  "fluency",
  "pronunciation",
  "grammar",
  "vocabulary",
  "coherence",
];

const GUARDRAIL_MAX_GAP = 14;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Smooth piecewise-linear interpolation along ascending or descending anchor points `[x, score]`.
 */
export function interpolateCurve(
  value: number,
  anchors: ReadonlyArray<readonly [number, number]>,
): number {
  if (!Number.isFinite(value) || anchors.length === 0) return 0;
  const first = anchors[0]!;
  const last = anchors[anchors.length - 1]!;
  const ascending = last[0] >= first[0];

  if (ascending) {
    if (value <= first[0]) return clamp(first[1], 0, 100);
    if (value >= last[0]) return clamp(last[1], 0, 100);
    for (let i = 0; i < anchors.length - 1; i++) {
      const [x0, y0] = anchors[i]!;
      const [x1, y1] = anchors[i + 1]!;
      if (value >= x0 && value <= x1) {
        const t = x1 === x0 ? 0 : (value - x0) / (x1 - x0);
        return clamp(y0 + t * (y1 - y0), 0, 100);
      }
    }
  } else {
    // Descending X anchors (e.g., lower pauses/min = higher score)
    if (value >= first[0]) return clamp(first[1], 0, 100);
    if (value <= last[0]) return clamp(last[1], 0, 100);
    for (let i = 0; i < anchors.length - 1; i++) {
      const [x0, y0] = anchors[i]!;
      const [x1, y1] = anchors[i + 1]!;
      if (value <= x0 && value >= x1) {
        const t = x0 === x1 ? 0 : (x0 - value) / (x0 - x1);
        return clamp(y0 + t * (y1 - y0), 0, 100);
      }
    }
  }
  return clamp(last[1], 0, 100);
}

/**
 * Maps any 0–100 score onto its CEFR band, sub-band, exact % inside the band,
 * and exact distance to the next CEFR band.
 *
 * Example: score = 74 -> B2 (range 60..79, next band 80)
 *   bandProgressPct = round((74 - 60) / (80 - 60) * 100) = 70%
 *   subLevel = "B2+" (High B2)
 *   pointsToNextLevel = 6 (toward C1)
 */
export function resolveCefrPlacement(rawScore: number): CefrBandPlacement {
  const score = round1(clamp(rawScore, 0, 100));
  const band =
    CEFR_BAND_DEFINITIONS.find((b) =>
      b.nextBandStart === null ? score >= b.minScore : score >= b.minScore && score < b.nextBandStart,
    ) ?? CEFR_BAND_DEFINITIONS[CEFR_BAND_DEFINITIONS.length - 1]!;

  const span =
    band.nextBandStart !== null ? band.nextBandStart - band.minScore : 100 - band.minScore;
  const fraction = span > 0 ? clamp((score - band.minScore) / span, 0, 1) : 1;
  const bandProgressPct = Math.round(fraction * 100);

  let tierLabel: "Low" | "Solid" | "High";
  let subLevel: CefrSubBand;

  if (band.level === "C2") {
    tierLabel = bandProgressPct >= 50 ? "High" : "Solid";
    subLevel = bandProgressPct >= 50 ? "C2+" : "C2";
  } else if (bandProgressPct < 34) {
    tierLabel = "Low";
    subLevel = `${band.level}-` as CefrSubBand;
  } else if (bandProgressPct < 67) {
    tierLabel = "Solid";
    subLevel = band.level as CefrSubBand;
  } else {
    tierLabel = "High";
    subLevel = `${band.level}+` as CefrSubBand;
  }

  const pointsToNextLevel =
    band.nextBandStart !== null ? round1(Math.max(0, band.nextBandStart - score)) : 0;

  return {
    score,
    cefrLevel: band.level,
    subLevel,
    tierLabel,
    bandProgressPct,
    pointsToNextLevel,
    nextCefrLevel: band.nextLevel,
  };
}

/**
 * Computes calibrated world-standard speaking score equivalents from a 0–100 SpeakCamp score.
 */
export function mapScoreToWorldEquivalents(rawScore: number): WorldStandardEquivalents {
  const placement = resolveCefrPlacement(rawScore);
  const band = CEFR_BAND_MAP[placement.cefrLevel];
  const fraction = clamp(placement.bandProgressPct / 100, 0, 1);

  const rawIelts = band.ieltsMin + fraction * (band.ieltsMax - band.ieltsMin);
  // IELTS bands are always reported in 0.5 increments
  const ielts = Math.round(rawIelts * 2) / 2;
  const toefl = Math.round(band.toeflMin + fraction * (band.toeflMax - band.toeflMin));
  const gse = Math.round(band.gseMin + fraction * (band.gseMax - band.gseMin));
  const cambridge = Math.round(
    band.cambridgeMin + fraction * (band.cambridgeMax - band.cambridgeMin),
  );

  return {
    cefr: placement.cefrLevel,
    cefrSubLevel: placement.subLevel,
    ielts: clamp(ielts, 1.0, 9.0),
    toefl: clamp(toefl, 0, 30),
    gse: clamp(gse, 10, 90),
    cambridge: clamp(cambridge, 80, 230),
  };
}

// ============================================================================
// Metric -> 0..100 CEFR-calibrated curves (aligned with implementation plan §3.3)
// ============================================================================

export function scoreWpmForCefr(wpm: number): number {
  // Fluent speaking peaks around 155–180 WPM; extreme rushing (>215) tapers slightly
  if (wpm <= 0) return 0;
  if (wpm > 195) {
    return clamp(96 - ((wpm - 195) / 50) * 14, 72, 96);
  }
  return interpolateCurve(wpm, [
    [0, 0],
    [45, 10],
    [75, 20], // A2 start
    [95, 40], // B1 start
    [120, 60], // B2 start
    [145, 80], // C1 start
    [165, 93], // C2 start
    [180, 98],
  ]);
}

export function scoreLongPausesForCefr(longPausesPerMin: number): number {
  return interpolateCurve(longPausesPerMin, [
    [10, 8],
    [6.0, 20], // A2 start
    [4.0, 40], // B1 start
    [2.5, 60], // B2 start
    [1.0, 80], // C1 start
    [0.3, 93], // C2 start
    [0, 98],
  ]);
}

export function scoreFillersForCefr(fillersPerMin: number): number {
  return interpolateCurve(fillersPerMin, [
    [12, 8],
    [7.0, 20], // A2 start
    [5.0, 40], // B1 start
    [3.0, 60], // B2 start
    [1.5, 80], // C1 start
    [0.5, 93], // C2 start
    [0, 98],
  ]);
}

export function scoreMlrForCefr(mlr: number): number {
  return interpolateCurve(mlr, [
    [0, 0],
    [2.0, 10],
    [3.5, 20], // A2 start
    [5.5, 40], // B1 start
    [8.0, 60], // B2 start
    [12.0, 80], // C1 start
    [16.0, 93], // C2 start
    [22.0, 99],
  ]);
}

export function scoreGrammarForCefr(grammarScore: number): number {
  return interpolateCurve(grammarScore, [
    [0, 0],
    [25, 10],
    [45, 20], // A2 start
    [60, 40], // B1 start
    [74, 60], // B2 start
    [85, 80], // C1 start
    [93, 93], // C2 start
    [100, 99],
  ]);
}

export function scoreStructureForCefr(structureScore: number): number {
  return interpolateCurve(structureScore, [
    [0, 0],
    [20, 10],
    [35, 20], // A2 start
    [50, 40], // B1 start
    [65, 60], // B2 start
    [78, 80], // C1 start
    [90, 93], // C2 start
    [100, 99],
  ]);
}

export function scorePronunciationForCefr(pronScore: number): number {
  return interpolateCurve(pronScore, [
    [0, 0],
    [30, 10],
    [50, 20], // A2 start
    [64, 40], // B1 start
    [75, 60], // B2 start
    [85, 80], // C1 start
    [92, 93], // C2 start
    [100, 99],
  ]);
}

export function scoreLexicalDiversityForCefr(mattr: number): number {
  return interpolateCurve(mattr, [
    [0, 0],
    [35, 10],
    [48, 20], // A2 start
    [56, 40], // B1 start
    [64, 60], // B2 start
    [72, 80], // C1 start
    [80, 93], // C2 start
    [92, 99],
  ]);
}

export function scoreVocabLevelForCefr(b2PlusPct: number): number {
  return interpolateCurve(b2PlusPct, [
    [0, 10],
    [5, 20], // A2 start
    [10, 40], // B1 start
    [18, 60], // B2 start
    [28, 80], // C1 start
    [40, 93], // C2 start
    [55, 99],
  ]);
}

export function scoreCoherenceForCefr(coherenceScore: number): number {
  return interpolateCurve(coherenceScore, [
    [0, 0],
    [25, 10],
    [40, 20], // A2 start
    [55, 40], // B1 start
    [70, 60], // B2 start
    [82, 80], // C1 start
    [92, 93], // C2 start
    [100, 99],
  ]);
}

interface BenchmarkSpec {
  metricKey: BenchmarkMetricKey;
  label: string;
  unit: string;
  direction: "gte" | "lte";
  scorer: (val: number) => number;
  bandTargets: Record<CefrLevel, string>;
}

const BENCHMARK_SPECS: readonly BenchmarkSpec[] = [
  {
    metricKey: "wpm",
    label: "Speaking Speed",
    unit: "WPM",
    direction: "gte",
    scorer: scoreWpmForCefr,
    bandTargets: {
      A1: "< 75 WPM",
      A2: "75–95 WPM",
      B1: "95–120 WPM",
      B2: "120–145 WPM",
      C1: "145–165 WPM",
      C2: "155–180 WPM",
    },
  },
  {
    metricKey: "long_pauses_per_min",
    label: "Long Pauses",
    unit: "/ min",
    direction: "lte",
    scorer: scoreLongPausesForCefr,
    bandTargets: {
      A1: "> 6.0 / min",
      A2: "4.0–6.0 / min",
      B1: "2.5–4.0 / min",
      B2: "1.0–2.5 / min",
      C1: "0.3–1.0 / min",
      C2: "≤ 0.3 / min",
    },
  },
  {
    metricKey: "fillers_per_min",
    label: "Filler Words",
    unit: "/ min",
    direction: "lte",
    scorer: scoreFillersForCefr,
    bandTargets: {
      A1: "> 7.0 / min",
      A2: "5.0–7.0 / min",
      B1: "3.0–5.0 / min",
      B2: "1.5–3.0 / min",
      C1: "0.5–1.5 / min",
      C2: "≤ 0.5 / min",
    },
  },
  {
    metricKey: "mlr",
    label: "Mean Length of Run",
    unit: "words",
    direction: "gte",
    scorer: scoreMlrForCefr,
    bandTargets: {
      A1: "< 3.5 words",
      A2: "3.5–5.5 words",
      B1: "5.5–8.0 words",
      B2: "8.0–12.0 words",
      C1: "12.0–16.0 words",
      C2: "16.0+ words",
    },
  },
  {
    metricKey: "grammar_score",
    label: "Grammar Accuracy",
    unit: "/ 100",
    direction: "gte",
    scorer: scoreGrammarForCefr,
    bandTargets: {
      A1: "< 45",
      A2: "45–60",
      B1: "60–74",
      B2: "74–85",
      C1: "85–93",
      C2: "93+",
    },
  },
  {
    metricKey: "structure_score",
    label: "Sentence Structure",
    unit: "/ 100",
    direction: "gte",
    scorer: scoreStructureForCefr,
    bandTargets: {
      A1: "< 35",
      A2: "35–50",
      B1: "50–65",
      B2: "65–78",
      C1: "78–90",
      C2: "90+",
    },
  },
  {
    metricKey: "pron_score",
    label: "Pronunciation Clarity",
    unit: "/ 100",
    direction: "gte",
    scorer: scorePronunciationForCefr,
    bandTargets: {
      A1: "< 50",
      A2: "50–64",
      B1: "64–75",
      B2: "75–85",
      C1: "85–92",
      C2: "92+",
    },
  },
  {
    metricKey: "lexical_diversity",
    label: "Lexical Diversity",
    unit: "%",
    direction: "gte",
    scorer: scoreLexicalDiversityForCefr,
    bandTargets: {
      A1: "< 48%",
      A2: "48–56%",
      B1: "56–64%",
      B2: "64–72%",
      C1: "72–80%",
      C2: "80%+",
    },
  },
  {
    metricKey: "vocab_level",
    label: "B2+ Vocabulary",
    unit: "%",
    direction: "gte",
    scorer: scoreVocabLevelForCefr,
    bandTargets: {
      A1: "< 5%",
      A2: "5–10%",
      B1: "10–18%",
      B2: "18–28%",
      C1: "28–40%",
      C2: "40%+",
    },
  },
  {
    metricKey: "coherence_score",
    label: "Coherence & Flow",
    unit: "/ 100",
    direction: "gte",
    scorer: scoreCoherenceForCefr,
    bandTargets: {
      A1: "< 40",
      A2: "40–55",
      B1: "55–70",
      B2: "70–82",
      C1: "82–92",
      C2: "92+",
    },
  },
];

const SKILL_TO_CAMP_METRICS: Record<LevelTestSkillKey, string[]> = {
  fluency: ["wpm", "long_pauses_per_min", "fillers_per_min"],
  pronunciation: ["pron_score", "shadow_minutes"],
  grammar: ["grammar_score", "structure_score"],
  vocabulary: ["lexical_diversity"],
  coherence: ["coherence_score", "structure_score"],
  listening: ["shadow_minutes", "coherence_score"],
};

/**
 * Computes the complete deterministic CEFR Level Test result from aggregated part evidence.
 */
export function computeLevelTestResult(input: LevelTestEvidenceInput): ComputedLevelTestResult {
  const s = input.spontaneous;

  // Guard against ultra-short / silent spontaneous responses (< 25 words cannot demonstrate B2+)
  const volumeCap =
    s.totalWords <= 5
      ? 18
      : s.totalWords < 20
        ? 38
        : s.totalWords < 45
          ? 58
          : s.totalWords < 75
            ? 74
            : 100;

  // 1. Fluency & Pace (20%)
  const wpmScore = scoreWpmForCefr(s.wpm);
  const pauseScore = scoreLongPausesForCefr(s.longPausesPerMin);
  const fillerScore = scoreFillersForCefr(s.fillersPerMin);
  const mlrScore = scoreMlrForCefr(s.mlr);
  const phonationScore = interpolateCurve(s.phonationRatio, [
    [25, 10],
    [45, 30],
    [60, 55],
    [72, 75],
    [82, 92],
    [92, 98],
  ]);
  const repairScore = interpolateCurve(s.repairsPerMin, [
    [8, 15],
    [5, 40],
    [3, 62],
    [1.5, 82],
    [0.5, 94],
    [0, 98],
  ]);

  const fluencyScore = clamp(
    Math.min(
      volumeCap,
      wpmScore * 0.28 +
        pauseScore * 0.22 +
        fillerScore * 0.16 +
        mlrScore * 0.18 +
        phonationScore * 0.1 +
        repairScore * 0.06,
    ),
    0,
    100,
  );

  // 2. Pronunciation & Clarity (20%)
  const spontaneousPron = scorePronunciationForCefr(
    s.pronScore * 0.55 + s.pronAccuracy * 0.25 + s.pronProsody * 0.2,
  );

  let pronunciationScore: number;
  if (input.readAloud) {
    const scriptedPron = scorePronunciationForCefr(
      input.readAloud.pronScore * 0.45 +
        input.readAloud.pronAccuracy * 0.25 +
        input.readAloud.pronProsody * 0.15 +
        input.readAloud.wordAccuracy * 0.15,
    );
    const repeatPron =
      input.listenRepeat && input.listenRepeat.completedCount > 0
        ? scorePronunciationForCefr(input.listenRepeat.pronScore)
        : null;

    pronunciationScore =
      repeatPron !== null
        ? scriptedPron * 0.5 + spontaneousPron * 0.35 + repeatPron * 0.15
        : scriptedPron * 0.55 + spontaneousPron * 0.45;
  } else {
    pronunciationScore = spontaneousPron;
  }
  pronunciationScore = clamp(pronunciationScore, 0, 100);

  // 3. Grammar & Structure (20%)
  const grammarMetricScore = scoreGrammarForCefr(s.grammarScore);
  const structureMetricScore = scoreStructureForCefr(s.structureScore);
  const clauseScore = interpolateCurve(s.errorFreeClauseRatio, [
    [20, 12],
    [45, 32],
    [65, 55],
    [80, 76],
    [92, 92],
    [100, 98],
  ]);
  const complexBonus = interpolateCurve(s.complexSentenceRatio, [
    [0, 20],
    [15, 42],
    [30, 66],
    [45, 84],
    [60, 95],
  ]);
  const spontaneousGrammar =
    grammarMetricScore * 0.45 +
    structureMetricScore * 0.3 +
    clauseScore * 0.15 +
    complexBonus * 0.1;

  const repeatGrammarSignal =
    input.listenRepeat && input.listenRepeat.completedCount > 0
      ? interpolateCurve(
          input.listenRepeat.b2PlusAccuracy ?? input.listenRepeat.overallAccuracy,
          [
            [20, 15],
            [45, 35],
            [65, 58],
            [80, 76],
            [90, 88],
            [97, 96],
          ],
        )
      : null;

  const grammarScore = clamp(
    Math.min(
      volumeCap,
      repeatGrammarSignal !== null
        ? spontaneousGrammar * 0.8 + repeatGrammarSignal * 0.2
        : spontaneousGrammar,
    ),
    0,
    100,
  );

  // 4. Vocabulary & Range (15%)
  const mattrScore = scoreLexicalDiversityForCefr(s.lexicalDiversity);
  const b2VocabScore = scoreVocabLevelForCefr(s.vocabLevel);
  const hasAiLexical = typeof s.aiLexicalScore === "number" && Number.isFinite(s.aiLexicalScore);
  const vocabRaw = hasAiLexical
    ? mattrScore * 0.3 + b2VocabScore * 0.35 + clamp(s.aiLexicalScore!, 0, 100) * 0.35
    : mattrScore * 0.45 + b2VocabScore * 0.55;
  const vocabularyScore = clamp(Math.min(volumeCap, vocabRaw), 0, 100);

  // 5. Coherence & Delivery (15%)
  const baseCoherence = scoreCoherenceForCefr(s.coherenceScore);
  const linkerScore = interpolateCurve(s.linkersPerMin, [
    [0, 20],
    [1, 42],
    [2.5, 65],
    [4.5, 84],
    [7, 94],
  ]);
  const taskScore =
    typeof s.aiTaskCompletionScore === "number" && Number.isFinite(s.aiTaskCompletionScore)
      ? clamp(s.aiTaskCompletionScore, 0, 100)
      : baseCoherence;
  const summarizeCoherence = input.listenSummarize
    ? clamp(
        input.listenSummarize.coherenceScore * 0.5 + input.listenSummarize.paraphraseScore * 0.5,
        0,
        100,
      )
    : null;

  const coherenceRaw =
    summarizeCoherence !== null
      ? baseCoherence * 0.45 + taskScore * 0.2 + linkerScore * 0.15 + summarizeCoherence * 0.2
      : baseCoherence * 0.55 + taskScore * 0.25 + linkerScore * 0.2;
  const coherenceScore = clamp(Math.min(volumeCap, coherenceRaw), 0, 100);

  // 6. Listening & Processing (10%)
  const listeningComponents: Array<{ score: number; weight: number }> = [];
  if (input.listenRepeat && input.listenRepeat.completedCount > 0) {
    const repeatListening = interpolateCurve(input.listenRepeat.overallAccuracy, [
      [15, 10],
      [40, 30],
      [60, 52],
      [78, 72],
      [90, 88],
      [98, 97],
    ]);
    listeningComponents.push({ score: repeatListening, weight: 0.5 });
  }
  if (input.quickFire && input.quickFire.completedCount > 0) {
    listeningComponents.push({
      score: clamp(input.quickFire.relevanceScore, 0, 100),
      weight: 0.2,
    });
  }
  if (input.listenSummarize) {
    const summarizeListening = clamp(
      input.listenSummarize.contentRetentionScore * 0.65 +
        input.listenSummarize.paraphraseScore * 0.35,
      0,
      100,
    );
    listeningComponents.push({ score: summarizeListening, weight: 0.3 });
  }

  let listeningScore: number;
  if (listeningComponents.length > 0) {
    const totalW = listeningComponents.reduce((sum, c) => sum + c.weight, 0);
    listeningScore = listeningComponents.reduce((sum, c) => sum + c.score * (c.weight / totalW), 0);
  } else {
    // Fallback if all audio-listening items were skipped
    listeningScore = coherenceScore * 0.6 + fluencyScore * 0.4;
  }
  listeningScore = clamp(listeningScore, 0, 100);

  const rawSkillScores: Record<LevelTestSkillKey, number> = {
    fluency: round1(fluencyScore),
    pronunciation: round1(pronunciationScore),
    grammar: round1(grammarScore),
    vocabulary: round1(vocabularyScore),
    coherence: round1(coherenceScore),
    listening: round1(listeningScore),
  };

  // Weighted overall composite
  const rawWeightedScore = round1(
    clamp(
      (Object.keys(SKILL_WEIGHTS) as LevelTestSkillKey[]).reduce(
        (sum, key) => sum + rawSkillScores[key] * SKILL_WEIGHTS[key],
        0,
      ),
      0,
      100,
    ),
  );

  // Weakest-link guardrail across core speaking pillars
  let lowestCoreKey: LevelTestSkillKey = "fluency";
  let lowestCoreVal = rawSkillScores.fluency;
  for (const key of CORE_GUARDRAIL_SKILLS) {
    if (rawSkillScores[key] < lowestCoreVal) {
      lowestCoreVal = rawSkillScores[key];
      lowestCoreKey = key;
    }
  }

  const maxAllowedByGuardrail = round1(clamp(lowestCoreVal + GUARDRAIL_MAX_GAP, 0, 100));
  const guardrailApplied = rawWeightedScore > maxAllowedByGuardrail;
  const overallScore = guardrailApplied ? maxAllowedByGuardrail : rawWeightedScore;

  const placement = resolveCefrPlacement(overallScore);
  const equivalents = mapScoreToWorldEquivalents(overallScore);

  const skills = {} as Record<LevelTestSkillKey, SkillPillarScore>;
  const skillOrder: LevelTestSkillKey[] = [
    "fluency",
    "pronunciation",
    "grammar",
    "vocabulary",
    "coherence",
    "listening",
  ];

  for (const key of skillOrder) {
    const p = resolveCefrPlacement(rawSkillScores[key]);
    skills[key] = {
      key,
      label: SKILL_LABELS[key],
      weight: SKILL_WEIGHTS[key],
      score: p.score,
      cefrLevel: p.cefrLevel,
      subLevel: p.subLevel,
      bandProgressPct: p.bandProgressPct,
      pointsToNextLevel: p.pointsToNextLevel,
      nextCefrLevel: p.nextCefrLevel,
      isBottleneck: guardrailApplied && key === lowestCoreKey,
    };
  }

  const skillList = skillOrder.map((k) => skills[k]);

  // Priority focus = lowest 2 skills
  const sortedByWeakest = [...skillList].sort((a, b) => a.score - b.score);
  const priorityFocusSkills = sortedByWeakest.slice(0, 2).map((item) => item.key);

  // Build recommended Camp metrics from weakest 2 skills
  const campMetricsSet = new Set<string>();
  for (const focusKey of priorityFocusSkills) {
    for (const metric of SKILL_TO_CAMP_METRICS[focusKey]) {
      campMetricsSet.add(metric);
    }
  }

  // Metric-by-metric comparison against CEFR standard ranges
  const currentBand = CEFR_BAND_MAP[placement.cefrLevel];
  const nextBandLevel = currentBand.nextLevel;
  const nextBandStart = currentBand.nextBandStart;

  const rawMetricValues: Record<BenchmarkMetricKey, number> = {
    wpm: round1(s.wpm),
    long_pauses_per_min: round1(s.longPausesPerMin),
    fillers_per_min: round1(s.fillersPerMin),
    mlr: round1(s.mlr),
    grammar_score: round1(s.grammarScore),
    structure_score: round1(s.structureScore),
    pron_score: round1(
      input.readAloud ? input.readAloud.pronScore * 0.55 + s.pronScore * 0.45 : s.pronScore,
    ),
    lexical_diversity: round1(s.lexicalDiversity),
    vocab_level: round1(s.vocabLevel),
    coherence_score: round1(s.coherenceScore),
  };

  const metricBenchmarks: MetricBenchmarkRow[] = BENCHMARK_SPECS.map((spec) => {
    const userValue = rawMetricValues[spec.metricKey];
    const normalizedScore = round1(spec.scorer(userValue));
    const metricPlacement = resolveCefrPlacement(normalizedScore);

    let status: BenchmarkStatus;
    if (nextBandStart !== null && normalizedScore >= nextBandStart) {
      status = "exceeds_next";
    } else if (normalizedScore >= currentBand.minScore) {
      status =
        nextBandStart !== null && nextBandStart - normalizedScore <= 8
          ? "approaching_next"
          : "meets_current";
    } else {
      status = "below_current";
    }

    return {
      metricKey: spec.metricKey,
      label: spec.label,
      unit: spec.unit,
      direction: spec.direction,
      userValue,
      normalizedScore,
      achievedCefr: metricPlacement.cefrLevel,
      currentBandTargetLabel: spec.bandTargets[placement.cefrLevel],
      nextBandTargetLabel: nextBandLevel ? spec.bandTargets[nextBandLevel] : null,
      status,
    };
  });

  return {
    overallScore,
    rawWeightedScore,
    guardrailApplied,
    bottleneckSkillKey: guardrailApplied ? lowestCoreKey : priorityFocusSkills[0] ?? null,
    placement,
    equivalents,
    skills,
    skillList,
    metricBenchmarks,
    priorityFocusSkills,
    recommendedCampMetrics: [...campMetricsSet],
  };
}
