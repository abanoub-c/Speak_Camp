import type {
  CampColorKey,
  CefrLevel,
  GoalDirection,
  RepeatTalkPrepSeconds,
  RepeatTalkTopicMode,
  ShadowingSource,
} from "@/types/domain";

export const CAMP_EMOJIS = [
  "⛺",
  "🔥",
  "🎙️",
  "🗣️",
  "🚀",
  "🏔️",
  "⚡",
  "🎯",
  "🌟",
  "🎧",
  "🧭",
  "🏆",
] as const;

export interface CampColorMeta {
  key: CampColorKey;
  label: string;
  cssVar: string;
}

export const CAMP_COLORS: readonly CampColorMeta[] = [
  { key: "ember", label: "Ember", cssVar: "var(--primary)" },
  { key: "trail", label: "Trail", cssVar: "var(--accent)" },
  { key: "sky", label: "Sky", cssVar: "var(--m-wpm)" },
  { key: "violet", label: "Violet", cssVar: "var(--m-pauses)" },
  { key: "amber", label: "Amber", cssVar: "var(--m-fillers)" },
  { key: "rose", label: "Rose", cssVar: "var(--m-comfort)" },
  { key: "cyan", label: "Cyan", cssVar: "var(--m-pron)" },
] as const;

export const CAMP_COLOR_MAP: Record<CampColorKey, CampColorMeta> = {
  ember: CAMP_COLORS[0]!,
  trail: CAMP_COLORS[1]!,
  sky: CAMP_COLORS[2]!,
  violet: CAMP_COLORS[3]!,
  amber: CAMP_COLORS[4]!,
  rose: CAMP_COLORS[5]!,
  cyan: CAMP_COLORS[6]!,
};

export const DURATION_PRESETS = [7, 14, 21, 30, 60, 90] as const;

export const WEEKDAY_LABELS = [
  { value: 0, short: "Sun", letter: "S" },
  { value: 1, short: "Mon", letter: "M" },
  { value: 2, short: "Tue", letter: "T" },
  { value: 3, short: "Wed", letter: "W" },
  { value: 4, short: "Thu", letter: "T" },
  { value: 5, short: "Fri", letter: "F" },
  { value: 6, short: "Sat", letter: "S" },
] as const;

export const SHADOWING_DAILY_MINUTES_PRESETS = [10, 15, 20, 30, 45] as const;

export const SHADOWING_CATEGORIES = [
  "Daily life",
  "Travel",
  "Business",
  "Tech",
  "Storytelling",
  "News",
  "Movies/TV",
  "Podcasts",
] as const;

export const SHADOWING_SOURCE_OPTIONS: ReadonlyArray<{
  value: ShadowingSource;
  label: string;
  description: string;
}> = [
  { value: "both", label: "Library + AI voice", description: "Mix YouTube videos and 1-min AI clips" },
  { value: "library", label: "Video library", description: "Curated YouTube shadowing library" },
  { value: "ai", label: "AI 1-min voice", description: "Custom scripts generated at your CEFR level" },
];

export const REPEAT_TALK_CATEGORIES = [
  "Self & Family",
  "Daily Routine",
  "Work & Career",
  "Travel",
  "Food",
  "Technology",
  "Hobbies",
  "Opinions & Debates",
  "Storytelling",
  "Job Interview",
  "Education",
  "Health",
  "Movies & Books",
  "Future Plans",
] as const;

export interface RepeatTalkPatternPreset {
  id: string;
  label: string;
  pattern: number[];
  description: string;
}

export const REPEAT_TALK_PATTERN_PRESETS: readonly RepeatTalkPatternPreset[] = [
  { id: "4-3-2", label: "4 / 3 / 2", pattern: [4, 3, 2], description: "Classic Nation fluency sprint (9 min)" },
  { id: "3-2-1", label: "3 / 2 / 1", pattern: [3, 2, 1], description: "Brisk 6-minute daily burst" },
  { id: "4-3-2-1", label: "4 / 3 / 2 / 1", pattern: [4, 3, 2, 1], description: "Extended 4-round endurance (10 min)" },
  { id: "2-1.5-1", label: "2 / 1.5 / 1", pattern: [2, 1.5, 1], description: "Quick warm-up drill (4.5 min)" },
];

export const REPEAT_TALK_TOPIC_MODE_OPTIONS: ReadonlyArray<{
  value: RepeatTalkTopicMode;
  label: string;
  description: string;
}> = [
  { value: "random", label: "Random prompt", description: "Fresh prompt every session" },
  { value: "pick", label: "Pick each time", description: "Choose or write your own topic" },
  { value: "weekly", label: "Same topic all week", description: "Deeply master one topic per week" },
];

export const REPEAT_TALK_PREP_CHOICES: ReadonlyArray<{
  value: RepeatTalkPrepSeconds;
  label: string;
}> = [
  { value: 0, label: "No prep (0s)" },
  { value: 30, label: "30 seconds" },
  { value: 60, label: "60 seconds" },
];

export const UPCOMING_EXERCISES = [
  {
    key: "read_aloud",
    name: "Read Aloud",
    description: "Pronunciation and rhythm drills on short curated passages.",
  },
  {
    key: "free_talk",
    name: "Free Talk",
    description: "Open-ended daily monologues with automatic CAF evaluation.",
  },
  {
    key: "picture_description",
    name: "Picture Description",
    description: "Describe scenes spontaneously to build descriptive vocabulary.",
  },
] as const;

export const TRACKABLE_METRIC_KEYS = [
  "wpm",
  "long_pauses_per_min",
  "fillers_per_min",
  "comfort",
  "grammar_score",
  "pron_score",
  "structure_score",
  "shadow_minutes",
  "rt_wpm_gain",
  "articulation_rate",
  "mlr",
  "phonation_ratio",
  "repairs_per_min",
  "lexical_diversity",
  "coherence_score",
] as const;

export type TrackableMetricKey = (typeof TRACKABLE_METRIC_KEYS)[number];

export interface MetricDefinition {
  key: TrackableMetricKey;
  label: string;
  shortLabel: string;
  unit: string;
  direction: GoalDirection;
  defaultTarget: number;
  min: number;
  max: number;
  step: number;
  cssVar: string;
  group: "core" | "extended";
  description: string;
  exerciseAffinity?: "shadowing" | "repeat_talk";
}

export const METRIC_DEFINITIONS: readonly MetricDefinition[] = [
  {
    key: "wpm",
    label: "Words per minute",
    shortLabel: "WPM",
    unit: "WPM",
    direction: "gte",
    defaultTarget: 130,
    min: 40,
    max: 240,
    step: 5,
    cssVar: "var(--m-wpm)",
    group: "core",
    description: "Spoken words per minute excluding fillers (fluent band: 120–160 WPM).",
  },
  {
    key: "long_pauses_per_min",
    label: "Long pauses / min",
    shortLabel: "Long pauses",
    unit: "/ min",
    direction: "lte",
    defaultTarget: 2,
    min: 0,
    max: 20,
    step: 0.5,
    cssVar: "var(--m-pauses)",
    group: "core",
    description: "Internal pauses longer than your threshold per minute of speaking.",
  },
  {
    key: "fillers_per_min",
    label: "Filler words / min",
    shortLabel: "Fillers",
    unit: "/ min",
    direction: "lte",
    defaultTarget: 2,
    min: 0,
    max: 30,
    step: 0.5,
    cssVar: "var(--m-fillers)",
    group: "core",
    description: "Contextual filler words (um, uh, like, you know…) per minute.",
  },
  {
    key: "comfort",
    label: "Comfort score",
    shortLabel: "Comfort",
    unit: "/ 5",
    direction: "gte",
    defaultTarget: 4,
    min: 1,
    max: 5,
    step: 0.5,
    cssVar: "var(--m-comfort)",
    group: "core",
    description: "How relaxed and confident you felt while speaking (1–5 self-check).",
  },
  {
    key: "grammar_score",
    label: "Grammar",
    shortLabel: "Grammar",
    unit: "/ 100",
    direction: "gte",
    defaultTarget: 85,
    min: 0,
    max: 100,
    step: 5,
    cssVar: "var(--m-grammar)",
    group: "core",
    description: "Accuracy score derived from grammar errors per 100 spoken words.",
  },
  {
    key: "pron_score",
    label: "Pronunciation",
    shortLabel: "Pronunciation",
    unit: "/ 100",
    direction: "gte",
    defaultTarget: 85,
    min: 0,
    max: 100,
    step: 5,
    cssVar: "var(--m-pron)",
    group: "core",
    description: "Clarity, phoneme accuracy, and prosody score (0–100).",
  },
  {
    key: "structure_score",
    label: "Sentence structure",
    shortLabel: "Structure",
    unit: "/ 100",
    direction: "gte",
    defaultTarget: 75,
    min: 0,
    max: 100,
    step: 5,
    cssVar: "var(--m-structure)",
    group: "core",
    description: "Sentence variety, completeness, and appropriate clause length.",
  },
  {
    key: "shadow_minutes",
    label: "Shadowing minutes / day",
    shortLabel: "Shadowing min",
    unit: "min",
    direction: "gte",
    defaultTarget: 15,
    min: 5,
    max: 180,
    step: 5,
    cssVar: "var(--m-shadow)",
    group: "extended",
    exerciseAffinity: "shadowing",
    description: "Active timer minutes spent shadowing each practice day.",
  },
  {
    key: "rt_wpm_gain",
    label: "Repeat Talk fluency gain",
    shortLabel: "RT fluency gain",
    unit: "%",
    direction: "gte",
    defaultTarget: 15,
    min: 0,
    max: 100,
    step: 5,
    cssVar: "var(--m-lexical)",
    group: "extended",
    exerciseAffinity: "repeat_talk",
    description: "Percentage WPM speedup from round 1 to the final round.",
  },
  {
    key: "articulation_rate",
    label: "Articulation rate",
    shortLabel: "Articulation",
    unit: "WPM",
    direction: "gte",
    defaultTarget: 150,
    min: 50,
    max: 260,
    step: 5,
    cssVar: "var(--m-wpm)",
    group: "extended",
    description: "Speaking speed during active speech only (excluding pauses).",
  },
  {
    key: "mlr",
    label: "Mean length of run",
    shortLabel: "Run length",
    unit: "words",
    direction: "gte",
    defaultTarget: 8,
    min: 1,
    max: 40,
    step: 1,
    cssVar: "var(--m-wpm)",
    group: "extended",
    description: "Average number of words spoken smoothly between pauses ≥ 250 ms.",
  },
  {
    key: "phonation_ratio",
    label: "Phonation time ratio",
    shortLabel: "Phonation",
    unit: "%",
    direction: "gte",
    defaultTarget: 75,
    min: 10,
    max: 100,
    step: 5,
    cssVar: "var(--m-pauses)",
    group: "extended",
    description: "Percentage of total recording time spent actively speaking.",
  },
  {
    key: "repairs_per_min",
    label: "Self-corrections / min",
    shortLabel: "Repairs",
    unit: "/ min",
    direction: "lte",
    defaultTarget: 2,
    min: 0,
    max: 20,
    step: 0.5,
    cssVar: "var(--m-fillers)",
    group: "extended",
    description: "False starts, repeated words, and mid-sentence restarts per minute.",
  },
  {
    key: "lexical_diversity",
    label: "Lexical diversity (MATTR)",
    shortLabel: "Lexical diversity",
    unit: "%",
    direction: "gte",
    defaultTarget: 70,
    min: 10,
    max: 100,
    step: 5,
    cssVar: "var(--m-lexical)",
    group: "extended",
    description: "Moving-average vocabulary richness across 50-word windows.",
  },
  {
    key: "coherence_score",
    label: "Coherence",
    shortLabel: "Coherence",
    unit: "/ 100",
    direction: "gte",
    defaultTarget: 80,
    min: 0,
    max: 100,
    step: 5,
    cssVar: "var(--m-structure)",
    group: "extended",
    description: "Logical flow, discourse markers, and topic relevance.",
  },
] as const;

export const METRIC_DEFINITION_MAP: Record<TrackableMetricKey, MetricDefinition> = Object.fromEntries(
  METRIC_DEFINITIONS.map((m) => [m.key, m]),
) as Record<TrackableMetricKey, MetricDefinition>;

export function getMetricDefinition(metricKey: string): MetricDefinition | undefined {
  return (METRIC_DEFINITION_MAP as Record<string, MetricDefinition | undefined>)[metricKey];
}

export function formatGoalTarget(direction: GoalDirection, target: number | null, unit: string): string {
  if (target === null) return "Tracking only";
  const symbol = direction === "gte" ? "≥" : "≤";
  return `${symbol} ${target} ${unit}`.trim();
}

export function getDefaultShadowingSettings(userCefrLevel: CefrLevel = "B1") {
  return {
    dailyMinutes: 15,
    levels: [userCefrLevel] as CefrLevel[],
    categories: ["Daily life", "Travel"],
    source: "both" as ShadowingSource,
    repetitionsPerClip: 3,
  };
}

export function getDefaultRepeatTalkSettings() {
  return {
    pattern: [4, 3, 2],
    categoryIds: ["Daily Routine", "Travel"],
    sessionsPerDay: 1,
    topicMode: "random" as RepeatTalkTopicMode,
    prepSeconds: 30 as RepeatTalkPrepSeconds,
  };
}
