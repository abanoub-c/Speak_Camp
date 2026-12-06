export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type CefrLevel = (typeof CEFR_LEVELS)[number];

export interface CefrLevelMeta {
  level: CefrLevel;
  label: string;
  description: string;
  badgeClass: string;
}

export const CEFR_LEVEL_META: Record<CefrLevel, CefrLevelMeta> = {
  A1: {
    level: "A1",
    label: "Beginner",
    description: "Everyday phrases, simple introductions, and basic needs.",
    badgeClass: "bg-cefr-a1/15 text-cefr-a1",
  },
  A2: {
    level: "A2",
    label: "Elementary",
    description: "Short routine conversations about family, work, and daily life.",
    badgeClass: "bg-cefr-a2/15 text-cefr-a2",
  },
  B1: {
    level: "B1",
    label: "Intermediate",
    description: "Handle travel, describe experiences, and explain opinions.",
    badgeClass: "bg-cefr-b1/15 text-cefr-b1",
  },
  B2: {
    level: "B2",
    label: "Upper Intermediate",
    description: "Speak fluently with native speakers on a wide range of topics.",
    badgeClass: "bg-cefr-b2/15 text-cefr-b2",
  },
  C1: {
    level: "C1",
    label: "Advanced",
    description: "Express complex ideas smoothly, spontaneously, and accurately.",
    badgeClass: "bg-cefr-c1/15 text-cefr-c1",
  },
  C2: {
    level: "C2",
    label: "Mastery",
    description: "Effortless precision, nuance, and idiomatic spoken control.",
    badgeClass: "bg-cefr-c2/15 text-cefr-c2",
  },
};

export const FREE_THEMES = ["midnight", "daybreak"] as const;
export type FreeTheme = (typeof FREE_THEMES)[number];

export const ALL_THEMES = [
  "midnight",
  "daybreak",
  "forest",
  "ocean",
  "sakura",
  "neon-night",
  "desert-sun",
] as const;
export type ThemeKey = (typeof ALL_THEMES)[number];

export const DAILY_GOAL_OPTIONS = [5, 10, 15, 20, 30] as const;

export const DEFAULT_FILLER_WORDS = [
  "um",
  "uh",
  "er",
  "ah",
  "hmm",
  "like",
  "you know",
  "I mean",
  "so",
  "basically",
  "actually",
  "literally",
  "kind of",
  "sort of",
  "well",
  "right",
  "okay",
] as const;

export const LONG_PAUSE_MIN_MS = 700;
export const LONG_PAUSE_MAX_MS = 3000;
export const LONG_PAUSE_DEFAULT_MS = 1000;

export interface NotificationPrefs {
  daily_reminder: boolean;
  streak_at_risk: boolean;
  camp_events: boolean;
  goal_achieved: boolean;
  level_up: boolean;
  personal_best: boolean;
  weekly_summary: boolean;
  quiet_hours_start?: string | null;
  quiet_hours_end?: string | null;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  daily_reminder: true,
  streak_at_risk: true,
  camp_events: true,
  goal_achieved: true,
  level_up: true,
  personal_best: true,
  weekly_summary: true,
  quiet_hours_start: null,
  quiet_hours_end: null,
};

export interface Profile {
  id: string;
  display_name: string;
  avatar_url: string | null;
  cefr_level: CefrLevel;
  timezone: string;
  daily_goal_minutes: number;
  reminder_time: string | null;
  theme: ThemeKey;
  filler_words: string[];
  long_pause_ms: number;
  streak_min_minutes: number;
  notification_prefs: NotificationPrefs;
  onboarded: boolean;
  verified_cefr_level?: CefrLevel | null;
  verified_cefr_score?: number | null;
  verified_cefr_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserStats {
  user_id: string;
  points_balance: number;
  lifetime_points: number;
  level: number;
  current_streak: number;
  longest_streak: number;
  total_practice_days: number;
  last_practice_date: string | null;
  streak_freezes: number;
  total_practice_seconds: number;
  total_sessions: number;
  camps_completed: number;
  created_at: string;
  updated_at: string;
}

export interface ShellUser {
  id: string;
  email: string | null;
  displayName: string;
  avatarUrl: string | null;
  timezone: string;
  theme: ThemeKey;
  cefrLevel: CefrLevel;
  pointsBalance: number;
  lifetimePoints: number;
  level: number;
  levelTitle: string;
  levelProgress: number;
  streakFreezes: number;
  doublePointsUntil: string | null;
  equippedAvatarFrame: AvatarFrameStyle | null;
  equippedProfileBadge: ProfileBadgeStyle | null;
  equippedCelebration: CelebrationStyle | null;
  unreadNotificationsCount: number;
}

/**
 * Points needed to go from level L to L+1 = 100 + 50 * (L - 1) (PRD §3.12).
 */
export function pointsForNextLevel(level: number): number {
  const safeLevel = Math.max(1, Math.floor(level));
  return 100 + 50 * (safeLevel - 1);
}

/**
 * Total lifetime points required to reach the start of level L.
 */
export function totalPointsToReachLevel(level: number): number {
  const safeLevel = Math.max(1, Math.floor(level));
  let total = 0;
  for (let l = 1; l < safeLevel; l++) {
    total += pointsForNextLevel(l);
  }
  return total;
}

/**
 * Progress fraction (0..100) within the current level.
 */
export function getLevelProgressPercent(lifetimePoints: number, level: number): number {
  const base = totalPointsToReachLevel(level);
  const span = pointsForNextLevel(level);
  const earned = Math.max(0, lifetimePoints - base);
  return Math.min(100, Math.round((earned / span) * 100));
}

export function getLevelTitle(level: number): string {
  if (level >= 30) return "Summit Master";
  if (level >= 20) return "Guide";
  if (level >= 15) return "Ranger";
  if (level >= 10) return "Trailblazer";
  if (level >= 5) return "Scout";
  return "Camper";
}

export function getInitials(displayName: string, email?: string | null): string {
  const source = displayName.trim() || email?.split("@")[0] || "C";
  const parts = source.split(/\s+/).filter(Boolean);
  const first = parts[0];
  const second = parts[1];
  if (first && second) {
    return `${first.charAt(0)}${second.charAt(0)}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export const CAMP_STATUSES = [
  "draft",
  "scheduled",
  "active",
  "paused",
  "completed",
  "abandoned",
] as const;
export type CampStatus = (typeof CAMP_STATUSES)[number];

export const CAMP_COLOR_KEYS = [
  "ember",
  "trail",
  "sky",
  "violet",
  "amber",
  "rose",
  "cyan",
] as const;
export type CampColorKey = (typeof CAMP_COLOR_KEYS)[number];

export const CAMP_EXERCISE_TYPES = ["shadowing", "repeat_talk"] as const;
export type CampExerciseType = (typeof CAMP_EXERCISE_TYPES)[number];

export const GOAL_DIRECTIONS = ["gte", "lte"] as const;
export type GoalDirection = (typeof GOAL_DIRECTIONS)[number];

export const SHADOWING_SOURCES = ["library", "ai", "both"] as const;
export type ShadowingSource = (typeof SHADOWING_SOURCES)[number];

export const REPEAT_TALK_TOPIC_MODES = ["random", "pick", "weekly"] as const;
export type RepeatTalkTopicMode = (typeof REPEAT_TALK_TOPIC_MODES)[number];

export const REPEAT_TALK_PREP_OPTIONS = [0, 30, 60] as const;
export type RepeatTalkPrepSeconds = (typeof REPEAT_TALK_PREP_OPTIONS)[number];

export interface ShadowingSettings {
  dailyMinutes: number;
  levels: CefrLevel[];
  categories: string[];
  source: ShadowingSource;
  repetitionsPerClip: number;
}

export interface RepeatTalkSettings {
  pattern: number[];
  categoryIds: string[];
  sessionsPerDay: number;
  topicMode: RepeatTalkTopicMode;
  prepSeconds: RepeatTalkPrepSeconds;
}

export type CampExercise =
  | {
      id: string;
      camp_id: string;
      exercise_type: "shadowing";
      settings: ShadowingSettings;
      sort_order: number;
    }
  | {
      id: string;
      camp_id: string;
      exercise_type: "repeat_talk";
      settings: RepeatTalkSettings;
      sort_order: number;
    };

export interface CampGoal {
  id: string;
  camp_id: string;
  metric_key: string;
  target: number | null;
  direction: GoalDirection;
  achieved_at: string | null;
}

export interface Camp {
  id: string;
  user_id: string;
  name: string;
  emoji: string;
  color: CampColorKey;
  description: string;
  start_date: string;
  end_date: string;
  num_days: number;
  practice_weekdays: number[];
  reminder_time: string | null;
  status: CampStatus;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CampWithDetails extends Camp {
  /** Effective status resolved against the user's local today date. */
  effective_status: CampStatus;
  exercises: CampExercise[];
  goals: CampGoal[];
}

export interface Quote {
  id: string;
  text: string;
  author: string;
}

export const SESSION_EXERCISE_TYPES = [
  "shadowing",
  "repeat_talk",
  "free_talk",
  "read_aloud",
  "lesson",
] as const;
export type SessionExerciseType = (typeof SESSION_EXERCISE_TYPES)[number];

export const RECORDING_STATUSES = [
  "uploading",
  "uploaded",
  "transcribing",
  "analyzing",
  "processing",
  "done",
  "failed",
] as const;
export type RecordingStatus = (typeof RECORDING_STATUSES)[number];

export const SESSION_STATUSES = [
  "in_progress",
  "uploading",
  "transcribing",
  "analyzing",
  "processing",
  "done",
  "failed",
] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const AI_PROVIDER_MODES = ["auto", "gemini", "groq"] as const;
export type AiProviderMode = (typeof AI_PROVIDER_MODES)[number];

export interface PauseSegment {
  start: number;
  end: number;
}

export interface WordTiming {
  w: string;
  start: number;
  end: number;
  conf?: number;
}

export type SentenceType =
  | "simple"
  | "compound"
  | "complex"
  | "compound_complex"
  | "fragment"
  | "run_on";

export interface AnalyzedSentence {
  text: string;
  type: SentenceType;
  clauses: number;
}

export interface GrammarErrorItem {
  original: string;
  correction: string;
  category: string;
  explanation: string;
}

export interface FillerOccurrence {
  word: string;
  index: number;
}

export type RepairKind = "false_start" | "repetition" | "reformulation";

export interface RepairItem {
  text: string;
  kind: RepairKind;
}

export interface VocabularyEstimate {
  b2PlusRatio: number;
  cefrEstimate: CefrLevel;
}

export interface CoherenceEstimate {
  score: number;
  comment: string;
}

export type MistakeType =
  | "grammar"
  | "pronunciation"
  | "filler"
  | "pause"
  | "structure"
  | "vocabulary";

export interface ExtractedMistake {
  type: MistakeType;
  key: string;
  title: string;
  original: string;
  correction: string;
}

export interface AiFeedbackSummary {
  strengths: string[];
  improvements: string[];
  tip: string;
}

export const PRONUNCIATION_SOUND_CATEGORIES = [
  "th",
  "v_b",
  "r_l",
  "p_b",
  "short_long_vowel",
  "word_stress",
  "final_consonant",
  "consonant_cluster",
  "other",
] as const;
export type PronunciationSoundCategory = (typeof PRONUNCIATION_SOUND_CATEGORIES)[number];

export interface MispronouncedWord {
  word: string;
  accuracy: number;
  issue?: string;
  sound?: PronunciationSoundCategory;
}

export interface FocusCheckExample {
  text: string;
  correct: boolean;
  correction?: string;
}

export interface AiFocusCheckItem {
  targetKey: string;
  correctUses: Array<{ text: string }>;
  errors: Array<{ original: string; correction: string }>;
}

export interface PronunciationResult {
  pronScore: number;
  pronAccuracy: number;
  pronFluency: number;
  pronProsody: number;
  pronCompleteness?: number;
  scripted?: boolean;
  mispronouncedWords: MispronouncedWord[];
  estimate: boolean;
  provider: string;
}

export interface AiAnalysisPayload {
  sentences: AnalyzedSentence[];
  grammarErrors: GrammarErrorItem[];
  fillers: FillerOccurrence[];
  repairs: RepairItem[];
  linkers: string[];
  vocabulary: VocabularyEstimate;
  coherence: CoherenceEstimate;
  contentIdeas: string[];
  mistakes: ExtractedMistake[];
  feedback: AiFeedbackSummary;
  focusCheck?: AiFocusCheckItem[];
}

export interface ShadowingEvaluationSummary {
  shadowAccuracy: number;
  shadowCompleteness: number;
  shadowPaceMatch: number | null;
  substitutions: number;
  deletions: number;
  insertions: number;
  matches: number;
  referenceWordCount: number;
  referenceWpm: number | null;
  referenceSource: "video" | "ai_clip";
}

export interface StoredRecordingAnalysis {
  ai: AiAnalysisPayload;
  pronunciation: PronunciationResult;
  contentRetention?: ContentRetentionDetail;
  shadowing?: ShadowingEvaluationSummary;
  meta: {
    sttProvider: string;
    analysisProvider: string;
    pronunciationProvider: string;
    fallbackUsed: boolean;
    trimmedDurationSec: number;
    speakingTimeSec: number;
    wordCount: number;
    evaluatedAt: string;
  };
}

export interface PracticeSession {
  id: string;
  user_id: string;
  camp_id: string | null;
  exercise_type: SessionExerciseType;
  category_id: string | null;
  retest_of_session_id: string | null;
  topic: string;
  video_id: string | null;
  ai_clip_id: string | null;
  pattern: number[] | null;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number;
  local_date: string;
  comfort_score: number | null;
  difficulty: number | null;
  notes: string;
  status: SessionStatus;
  points_awarded: number;
  created_at: string;
  updated_at: string;
}

export interface CategoryRecord {
  id: string;
  user_id: string | null;
  exercise_type: "repeat_talk" | "shadowing" | "free_talk";
  name: string;
  icon: string;
  color: CampColorKey;
  is_custom: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface TopicRecord {
  id: string;
  category_id: string;
  user_id: string | null;
  prompt: string;
  cefr_level: CefrLevel;
  created_at: string;
  updated_at: string;
}

export interface ContentRetentionDetail {
  retentionScore: number;
  retainedIdeas: string[];
  droppedIdeas: string[];
  summary: string;
  provider: string;
}

export interface RecordingRecord {
  id: string;
  session_id: string;
  user_id: string;
  round_index: number;
  target_seconds: number | null;
  audio_path: string;
  duration_seconds: number;
  mime_type: string;
  transcript: string | null;
  words: WordTiming[] | null;
  pauses: PauseSegment[];
  analysis: StoredRecordingAnalysis | null;
  status: RecordingStatus;
  error_message: string | null;
  created_at: string;
  updated_at: string;
  signed_audio_url?: string | null;
}

export interface MetricResultRecord {
  id: string;
  recording_id: string | null;
  session_id: string;
  user_id: string;
  camp_id: string | null;
  metric_key: string;
  value: number;
  local_date: string;
  exercise_type: SessionExerciseType;
  created_at: string;
}

export const SHADOWING_ACCENTS = ["US", "UK", "AU", "CA", "IN", "IE", "Other"] as const;
export type ShadowingAccent = (typeof SHADOWING_ACCENTS)[number];

export const TTS_ENGINE_PREFERENCES = ["auto", "gemini", "deepgram"] as const;
export type TtsEnginePreference = (typeof TTS_ENGINE_PREFERENCES)[number];

export interface TranscriptCueWord {
  w: string;
  start: number;
  end: number;
}

export interface TranscriptCue {
  start: number;
  end: number;
  text: string;
  /** Optional word-level timestamps (e.g. from YouTube json3 ASR captions). */
  words?: TranscriptCueWord[];
}

export interface VideoRecord {
  id: string;
  user_id: string | null;
  youtube_id: string;
  title: string;
  channel: string;
  thumbnail_url: string;
  duration_seconds: number;
  cefr_level: CefrLevel;
  category: string;
  accent: ShadowingAccent;
  transcript: TranscriptCue[];
  created_at: string;
  updated_at: string;
}

export interface AiClipWordTiming {
  w: string;
  start: number;
  end: number;
  sentenceIndex: number;
}

export interface AiClipRecord {
  id: string;
  user_id: string;
  topic: string;
  cefr_level: CefrLevel;
  accent: ShadowingAccent;
  voice: string;
  speed: number;
  script: string;
  audio_path: string;
  duration_seconds: number;
  word_timings: AiClipWordTiming[];
  created_at: string;
  updated_at: string;
  signed_audio_url?: string | null;
}

export type AiUsageKind = "tts" | "deep_report";

export const SHOP_ITEM_KINDS = ["theme", "powerup", "ai_credit", "cosmetic"] as const;
export type ShopItemKind = (typeof SHOP_ITEM_KINDS)[number];

export const POINTS_LEDGER_REASONS = [
  "session_complete",
  "practice_minutes",
  "camp_tasks_done",
  "goal_hit",
  "personal_best",
  "streak_milestone",
  "camp_complete",
  "mistake_mastered",
  "level_test_complete",
  "lesson_complete",
  "lesson_learned",
  "purchase",
  "double_points_bonus",
  "adjustment",
] as const;
export type PointsLedgerReason = (typeof POINTS_LEDGER_REASONS)[number];

export type CosmeticSlot = "avatar_frame" | "profile_badge" | "celebration";
export type AvatarFrameStyle = "ember-glow" | "trail-crown" | "summit-gold";
export type ProfileBadgeStyle = "campfire-keeper" | "fluency-spark";
export type CelebrationStyle = "fireflies";

export interface ShopItemPayload {
  themeKey?: ThemeKey;
  mode?: "dark" | "light";
  isFree?: boolean;
  powerupType?: "streak_freeze" | "double_points";
  maxStack?: number;
  durationHours?: number;
  creditKind?: "tts" | "deep_report" | "topic_pack";
  grantAmount?: number;
  cosmeticSlot?: CosmeticSlot;
  frameStyle?: AvatarFrameStyle;
  badgeStyle?: ProfileBadgeStyle;
  celebrationStyle?: CelebrationStyle;
  icon?: string;
}

export interface ShopItemRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  kind: ShopItemKind;
  price: number;
  payload: ShopItemPayload;
  sort_order: number;
  active: boolean;
}

export interface UserInventoryRecord {
  id: string;
  user_id: string;
  item_id: string;
  quantity: number;
  equipped: boolean;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ShopItemWithOwnership extends ShopItemRecord {
  owned: boolean;
  quantity: number;
  equipped: boolean;
  expiresAt: string | null;
  isActiveNow: boolean;
}

export interface PointsLedgerEntry {
  id: string;
  user_id: string;
  amount: number;
  reason: PointsLedgerReason;
  ref_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface RewardBreakdownItem {
  reason: PointsLedgerReason;
  label: string;
  amount: number;
  doubled?: boolean;
}

export interface GamificationRewardSummary {
  totalPointsAwarded: number;
  breakdown: RewardBreakdownItem[];
  newBalance: number;
  newLifetimePoints: number;
  previousLevel: number;
  newLevel: number;
  newLevelTitle: string;
  leveledUp: boolean;
  doublePointsActive: boolean;
  streak: {
    currentStreak: number;
    longestStreak: number;
    totalPracticeDays: number;
    streakIncremented: boolean;
    freezesConsumed: number;
    milestoneReached: number | null;
    qualifiedToday: boolean;
  };
}

export const MISTAKE_STATUSES = ["open", "practicing", "mastered"] as const;
export type MistakeStatus = (typeof MISTAKE_STATUSES)[number];

export const DRILL_ITEM_KINDS = ["say_sentence", "transform", "mini_talk"] as const;
export type DrillItemKind = (typeof DRILL_ITEM_KINDS)[number];

export interface MistakeExampleItem {
  sentence: string;
  highlight: string;
  note: string;
}

export interface DrillItem {
  id: string;
  kind: DrillItemKind;
  instruction: string;
  prompt: string;
  hint: string;
  targetAnswer: string;
  targetSeconds?: number;
}

export interface MistakeDrillPack {
  generatedAt: string;
  cefrLevel: CefrLevel;
  provider: string;
  items: DrillItem[];
}

export interface MistakeRecord {
  id: string;
  user_id: string;
  type: MistakeType;
  key: string;
  title: string;
  explanation: string;
  examples: MistakeExampleItem[];
  drill_pack: MistakeDrillPack | null;
  occurrences: number;
  impact: 1 | 2 | 3;
  archived_at: string | null;
  pinned_next: boolean;
  last_seen_at: string;
  status: MistakeStatus;
  consecutive_drill_passes: number;
  clean_sessions_since_practice: number;
  last_practiced_at: string | null;
  mastered_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MistakeOccurrenceRecord {
  id: string;
  mistake_id: string;
  user_id: string;
  recording_id: string | null;
  session_id?: string | null;
  session_topic?: string | null;
  original: string;
  correction: string;
  context: string;
  created_at: string;
}

export interface DrillAttemptRecord {
  id: string;
  mistake_id: string;
  user_id: string;
  item_kind: DrillItemKind;
  item_prompt: string;
  target_answer: string;
  audio_path: string | null;
  transcript: string;
  passed: boolean;
  score: number | null;
  feedback: string;
  created_at: string;
  signed_audio_url?: string | null;
}

export interface MistakeListItem extends MistakeRecord {
  priorityScore: number;
  priorityTier: "high" | "medium" | "low";
  latestOccurrence: {
    original: string;
    correction: string;
    context: string;
  } | null;
  drillAttemptCount: number;
}

export const NOTIFICATION_TYPES = [
  "daily_reminder",
  "streak_at_risk",
  "camp_starts_tomorrow",
  "camp_ends_soon",
  "camp_completed",
  "goal_achieved",
  "level_up",
  "personal_best",
  "streak_milestone",
  "weekly_summary",
  "test",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface NotificationRecord {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string;
  metadata: Record<string, unknown>;
  dedupe_key: string | null;
  read_at: string | null;
  created_at: string;
}

export interface PushSubscriptionSummary {
  id: string;
  endpoint: string;
  user_agent: string;
  last_used_at: string | null;
  created_at: string;
}

export const LEVEL_TEST_MODES = ["full", "quick"] as const;
export type LevelTestMode = (typeof LEVEL_TEST_MODES)[number];

export const LEVEL_TEST_STATUSES = [
  "in_progress",
  "scoring",
  "completed",
  "abandoned",
  "failed",
] as const;
export type LevelTestStatus = (typeof LEVEL_TEST_STATUSES)[number];

export const LEVEL_TEST_PART_KEYS = [
  "read_aloud",
  "listen_repeat",
  "quick_fire",
  "long_turn",
  "listen_summarize",
] as const;
export type LevelTestPartKey = (typeof LEVEL_TEST_PART_KEYS)[number];

export const LEVEL_TEST_ITEM_STATUSES = [
  "pending",
  "uploaded",
  "transcribing",
  "analyzing",
  "done",
  "failed",
  "skipped",
] as const;
export type LevelTestItemStatus = (typeof LEVEL_TEST_ITEM_STATUSES)[number];

export interface LevelTestPromptPayload {
  audioKey?: string;
  title: string;
  instruction: string;
  /** Displayed passage / question / cue card prompt. */
  promptText: string;
  /** Optional bullet points (used in Part 4 Long Turn). */
  bulletPoints?: string[];
  /** Reference text for scripted scoring (Part 1 Read Aloud & Part 2 Listen & Repeat). */
  referenceText?: string;
  /** Spoken audio script synthesized via TTS (Part 2, Part 3, Part 5). */
  audioScript?: string;
  /** Key reference ideas expected in Part 5 summary. */
  expectedIdeas?: string[];
  /** Hide text while audio plays (true for Part 2 & Part 5). */
  hideTextDuringAudio?: boolean;
  /** Maximum audio replays allowed (0 = unlimited, 1 = 1 replay / 2 total plays). */
  maxReplays?: number;
  prepSeconds: number;
  recordSeconds: number;
}

export interface LevelTestItemAnalysis {
  ai?: AiAnalysisPayload;
  pronunciation?: PronunciationResult;
  alignment?: {
    wordAccuracy: number;
    completeness: number;
    matches: number;
    substitutions: number;
    deletions: number;
    insertions: number;
    referenceWordCount: number;
  };
  taskRubric?: {
    relevanceScore: number;
    lexicalRangeScore: number;
    taskCompletionScore: number;
    paraphraseScore?: number;
    contentRetentionScore?: number;
    retainedIdeas?: string[];
    missedIdeas?: string[];
    comment: string;
  };
  meta?: {
    sttProvider: string;
    analysisProvider?: string;
    pronunciationProvider?: string;
    wordCount: number;
    evaluatedAt: string;
  };
}

export interface LevelTestCoachSummary {
  headline: string;
  strengths: string[];
  bottlenecks: string[];
  nextLevelPlan: string[];
  recommendedCampFocus: string;
  recommendedCampMetrics: string[];
  guardrailApplied: boolean;
  bottleneckSkillKey: string | null;
  rawWeightedScore: number;
  provider?: string;
}

export interface LevelTestItemRecord {
  id: string;
  test_id: string;
  user_id: string;
  part_key: LevelTestPartKey;
  part_order: number;
  item_index: number;
  target_cefr: CefrLevel;
  prompt_payload: LevelTestPromptPayload;
  audio_path: string | null;
  duration_seconds: number;
  mime_type: string | null;
  transcript: string | null;
  words: WordTiming[] | null;
  pauses: PauseSegment[];
  metrics: Record<string, number> | null;
  analysis: LevelTestItemAnalysis | null;
  item_score: number | null;
  status: LevelTestItemStatus;
  error_message: string | null;
  created_at: string;
  updated_at: string;
  signed_audio_url?: string | null;
}

export interface LevelTestRecord {
  id: string;
  user_id: string;
  mode: LevelTestMode;
  form_id: string;
  status: LevelTestStatus;
  current_part_index: number;
  overall_score: number | null;
  cefr_level: CefrLevel | null;
  cefr_sub_level: string | null;
  band_progress_pct: number | null;
  points_to_next_level: number | null;
  next_cefr_level: Exclude<CefrLevel, "A1"> | null;
  skill_scores: Record<string, unknown> | null;
  metric_benchmarks: unknown[] | null;
  equivalents: Record<string, unknown> | null;
  coach_summary: LevelTestCoachSummary | null;
  applied_to_profile: boolean;
  local_date: string;
  duration_seconds: number;
  points_awarded: number;
  started_at: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

// ============================================================================
// Phase 12 — Daily Lessons, Spaced Reviews & Focus Checks
// ============================================================================

export const LESSON_SOURCES = ["fix", "growth"] as const;
export type LessonSource = (typeof LESSON_SOURCES)[number];

export const LESSON_KINDS = ["grammar_rule", "chunk", "pronunciation", "fluency"] as const;
export type LessonKind = (typeof LESSON_KINDS)[number];

export const LESSON_STATUSES = ["ready", "in_progress", "completed", "skipped"] as const;
export type LessonStatus = (typeof LESSON_STATUSES)[number];

export const LESSON_REVIEW_STATUSES = ["learning", "learned", "relapsed"] as const;
export type LessonReviewStatus = (typeof LESSON_REVIEW_STATUSES)[number];

export const LESSON_ATTEMPT_STEPS = ["try", "practice", "review", "use"] as const;
export type LessonAttemptStep = (typeof LESSON_ATTEMPT_STEPS)[number];

export type PatternImpact = 1 | 2 | 3;

export interface LessonNoticeContent {
  yourSentence: string;
  recordingId?: string | null;
  startSec?: number | null;
  correction: string;
  contextNote?: string;
}

export interface LessonTryContent {
  instruction: string;
  hint: string;
}

export interface LessonLearnContent {
  rule: string;
  chunk?: string | null;
  examples: MistakeExampleItem[];
}

export interface LessonUseContent {
  prompt: string;
  targetSeconds: number;
  modelIdea: string;
}

export interface LessonFocusContent {
  label: string;
  targetForms: string[];
  avoidForms: string[];
}

export interface LessonContent {
  notice: LessonNoticeContent;
  tryIt: LessonTryContent;
  learn: LessonLearnContent;
  practice: DrillItem[];
  useIt: LessonUseContent;
  focus: LessonFocusContent;
  /** Optional explanation of why this lesson was picked today (e.g. "Seen 6× in 3 sessions"). */
  reasonSummary?: string;
}

export interface LessonRecord {
  id: string;
  user_id: string;
  local_date: string;
  source: LessonSource;
  mistake_id: string | null;
  growth_key: string | null;
  target_key: string;
  kind: LessonKind;
  title: string;
  content: LessonContent;
  provider: string;
  status: LessonStatus;
  carried_from_date: string | null;
  started_at: string | null;
  completed_at: string | null;
  duration_seconds: number;
  score: number | null;
  created_at: string;
  updated_at: string;
}

export interface LessonReviewRecord {
  id: string;
  user_id: string;
  lesson_id: string;
  mistake_id: string | null;
  target_key: string;
  title: string;
  kind: LessonKind;
  step: number;
  due_date: string;
  last_reviewed_at: string | null;
  lapses: number;
  status: LessonReviewStatus;
  good_use_dates: string[];
  relapse_count: number;
  learned_at: string | null;
  before_recording_id: string | null;
  after_recording_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface LessonAttemptRecord {
  id: string;
  lesson_id: string;
  user_id: string;
  review_id: string | null;
  step: LessonAttemptStep;
  item_id: string;
  item_prompt: string;
  audio_path: string | null;
  transcript: string;
  passed: boolean;
  score: number | null;
  feedback: string;
  improved_sentence: string;
  created_at: string;
  signed_audio_url?: string | null;
}

export interface LessonFocusCheckRecord {
  id: string;
  user_id: string;
  lesson_id: string;
  recording_id: string;
  session_id: string;
  target_key: string;
  local_date: string;
  correct_uses: number;
  errors: number;
  examples: FocusCheckExample[];
  created_at: string;
}
