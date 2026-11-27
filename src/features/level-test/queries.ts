import type {
  MetricBenchmarkRow,
  SkillPillarScore,
  WorldStandardEquivalents,
  LevelTestSkillKey,
} from "@/lib/metrics/cefr-scoring";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type {
  CefrLevel,
  LevelTestCoachSummary,
  LevelTestItemAnalysis,
  LevelTestItemRecord,
  LevelTestMode,
  LevelTestPartKey,
  LevelTestPromptPayload,
  LevelTestRecord,
  LevelTestStatus,
  PauseSegment,
  WordTiming,
} from "@/types/domain";

export interface ParsedLevelTest extends Omit<
  LevelTestRecord,
  "skill_scores" | "metric_benchmarks" | "equivalents"
> {
  skill_scores: Record<LevelTestSkillKey, SkillPillarScore> | null;
  metric_benchmarks: MetricBenchmarkRow[] | null;
  equivalents: WorldStandardEquivalents | null;
}

export interface LevelTestHubData {
  latestCompleted: ParsedLevelTest | null;
  previousCompleted: ParsedLevelTest | null;
  inProgressTest: {
    test: ParsedLevelTest;
    completedItems: number;
    totalItems: number;
  } | null;
  history: ParsedLevelTest[];
  profileCefrLevel: CefrLevel;
}

export interface LevelTestSessionData {
  test: ParsedLevelTest;
  items: LevelTestItemRecord[];
  longPauseMs: number;
}

export interface LevelTestReportData {
  test: ParsedLevelTest;
  previousTest: ParsedLevelTest | null;
  items: LevelTestItemRecord[];
  profileCefrLevel: CefrLevel;
  userFillerWords: string[];
}

function normalizeTestRow(raw: Record<string, unknown>): ParsedLevelTest {
  return {
    id: String(raw.id),
    user_id: String(raw.user_id),
    mode: (raw.mode as LevelTestMode) ?? "full",
    form_id: String(raw.form_id ?? "form-a"),
    status: (raw.status as LevelTestStatus) ?? "in_progress",
    current_part_index: Number(raw.current_part_index ?? 0),
    overall_score: raw.overall_score !== null && raw.overall_score !== undefined ? Number(raw.overall_score) : null,
    cefr_level: (raw.cefr_level as CefrLevel | null) ?? null,
    cefr_sub_level: typeof raw.cefr_sub_level === "string" ? raw.cefr_sub_level : null,
    band_progress_pct:
      raw.band_progress_pct !== null && raw.band_progress_pct !== undefined
        ? Number(raw.band_progress_pct)
        : null,
    points_to_next_level:
      raw.points_to_next_level !== null && raw.points_to_next_level !== undefined
        ? Number(raw.points_to_next_level)
        : null,
    next_cefr_level: (raw.next_cefr_level as Exclude<CefrLevel, "A1"> | null) ?? null,
    skill_scores:
      (raw.skill_scores as Record<LevelTestSkillKey, SkillPillarScore> | null) ?? null,
    metric_benchmarks: (raw.metric_benchmarks as MetricBenchmarkRow[] | null) ?? null,
    equivalents: (raw.equivalents as WorldStandardEquivalents | null) ?? null,
    coach_summary: (raw.coach_summary as LevelTestCoachSummary | null) ?? null,
    applied_to_profile: Boolean(raw.applied_to_profile),
    local_date: String(raw.local_date ?? ""),
    duration_seconds: Number(raw.duration_seconds ?? 0),
    points_awarded: Number(raw.points_awarded ?? 0),
    started_at: String(raw.started_at ?? ""),
    completed_at: typeof raw.completed_at === "string" ? raw.completed_at : null,
    created_at: String(raw.created_at ?? ""),
    updated_at: String(raw.updated_at ?? ""),
  };
}

function normalizeItemRow(
  raw: Record<string, unknown>,
  signedAudioUrl?: string | null,
): LevelTestItemRecord {
  return {
    id: String(raw.id),
    test_id: String(raw.test_id),
    user_id: String(raw.user_id),
    part_key: raw.part_key as LevelTestPartKey,
    part_order: Number(raw.part_order ?? 0),
    item_index: Number(raw.item_index ?? 0),
    target_cefr: (raw.target_cefr as CefrLevel) ?? "B1",
    prompt_payload: raw.prompt_payload as unknown as LevelTestPromptPayload,
    audio_path: typeof raw.audio_path === "string" ? raw.audio_path : null,
    duration_seconds: Number(raw.duration_seconds ?? 0),
    mime_type: typeof raw.mime_type === "string" ? raw.mime_type : null,
    transcript: typeof raw.transcript === "string" ? raw.transcript : null,
    words: (raw.words as WordTiming[] | null) ?? null,
    pauses: Array.isArray(raw.pauses) ? (raw.pauses as PauseSegment[]) : [],
    metrics: (raw.metrics as Record<string, number> | null) ?? null,
    analysis: (raw.analysis as LevelTestItemAnalysis | null) ?? null,
    item_score:
      raw.item_score !== null && raw.item_score !== undefined ? Number(raw.item_score) : null,
    status: raw.status as LevelTestItemRecord["status"],
    error_message: typeof raw.error_message === "string" ? raw.error_message : null,
    created_at: String(raw.created_at ?? ""),
    updated_at: String(raw.updated_at ?? ""),
    signed_audio_url: signedAudioUrl ?? null,
  };
}

export async function getLevelTestHubData(
  userId: string,
  profileCefrLevel: CefrLevel,
): Promise<LevelTestHubData> {
  if (!isSupabaseConfigured()) {
    return {
      latestCompleted: null,
      previousCompleted: null,
      inProgressTest: null,
      history: [],
      profileCefrLevel,
    };
  }

  const supabase = await createClient();

  const { data: testsRaw } = await supabase
    .from("level_tests")
    .select("*")
    .eq("user_id", userId)
    .in("status", ["completed", "in_progress", "scoring"])
    .order("created_at", { ascending: false })
    .limit(40);

  const allTests = (testsRaw ?? []).map((row) =>
    normalizeTestRow(row as unknown as Record<string, unknown>),
  );

  const completed = allTests.filter((t) => t.status === "completed");
  const active = allTests.find((t) => t.status === "in_progress" || t.status === "scoring") ?? null;

  let inProgressTest: LevelTestHubData["inProgressTest"] = null;
  if (active) {
    const { data: items } = await supabase
      .from("level_test_items")
      .select("status")
      .eq("test_id", active.id)
      .eq("user_id", userId);
    const totalItems = items?.length ?? 0;
    const completedItems = (items ?? []).filter((i) =>
      ["uploaded", "transcribing", "analyzing", "done", "skipped"].includes(i.status),
    ).length;
    inProgressTest = {
      test: active,
      completedItems,
      totalItems,
    };
  }

  return {
    latestCompleted: completed[0] ?? null,
    previousCompleted: completed[1] ?? null,
    inProgressTest,
    history: completed,
    profileCefrLevel,
  };
}

export async function getLevelTestSessionData(
  testId: string,
  userId: string,
): Promise<LevelTestSessionData | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();

  const [{ data: testRow }, { data: itemRows }, { data: profile }] = await Promise.all([
    supabase
      .from("level_tests")
      .select("*")
      .eq("id", testId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("level_test_items")
      .select("*")
      .eq("test_id", testId)
      .eq("user_id", userId)
      .order("part_order", { ascending: true })
      .order("item_index", { ascending: true }),
    supabase.from("profiles").select("long_pause_ms").eq("id", userId).maybeSingle(),
  ]);

  if (!testRow) return null;

  return {
    test: normalizeTestRow(testRow as unknown as Record<string, unknown>),
    items: (itemRows ?? []).map((row) =>
      normalizeItemRow(row as unknown as Record<string, unknown>),
    ),
    longPauseMs: profile?.long_pause_ms ?? 1000,
  };
}

export async function getLevelTestReportData(
  testId: string,
  userId: string,
  profileCefrLevel: CefrLevel,
  userFillerWords: string[],
): Promise<LevelTestReportData | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();

  const [{ data: testRow }, { data: itemRows }] = await Promise.all([
    supabase
      .from("level_tests")
      .select("*")
      .eq("id", testId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("level_test_items")
      .select("*")
      .eq("test_id", testId)
      .eq("user_id", userId)
      .order("part_order", { ascending: true })
      .order("item_index", { ascending: true }),
  ]);

  if (!testRow) return null;

  const test = normalizeTestRow(testRow as unknown as Record<string, unknown>);

  // Find the most recent completed test strictly before this one for delta comparison
  const { data: prevRows } = await supabase
    .from("level_tests")
    .select("*")
    .eq("user_id", userId)
    .eq("status", "completed")
    .lt("created_at", test.created_at)
    .order("created_at", { ascending: false })
    .limit(1);

  const previousTest = prevRows?.[0]
    ? normalizeTestRow(prevRows[0] as unknown as Record<string, unknown>)
    : null;

  // Generate 1-hour signed audio URLs for recorded items
  const audioPaths = (itemRows ?? [])
    .map((r) => r.audio_path)
    .filter((p): p is string => typeof p === "string" && p.length > 0);

  const signedUrlMap = new Map<string, string>();
  if (audioPaths.length > 0) {
    const { data: signedList } = await supabase.storage
      .from("recordings")
      .createSignedUrls(audioPaths, 3600);
    for (const entry of signedList ?? []) {
      if (entry.path && entry.signedUrl) {
        signedUrlMap.set(entry.path, entry.signedUrl);
      }
    }
  }

  const items = (itemRows ?? []).map((row) =>
    normalizeItemRow(
      row as unknown as Record<string, unknown>,
      row.audio_path ? signedUrlMap.get(row.audio_path) ?? null : null,
    ),
  );

  return {
    test,
    previousTest,
    items,
    profileCefrLevel,
    userFillerWords,
  };
}
