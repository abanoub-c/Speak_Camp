import { cache } from "react";
import type { MetricChartPoint } from "@/components/charts/MetricChart";
import { getUserCamps } from "@/features/camps/queries";
import { getConfiguredAiProviders, type ConfiguredAiProviders } from "@/lib/ai/models";
import { formatDateKeyShort } from "@/lib/date/camp-days";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import type {
  CampColorKey,
  CategoryRecord,
  CefrLevel,
  PracticeSession,
  RecordingRecord,
  RecordingStatus,
  RepeatTalkSettings,
  SessionExerciseType,
  SessionStatus,
  StoredRecordingAnalysis,
  TopicRecord,
  WordTiming,
  PauseSegment,
} from "@/types/domain";
import { uuidParamSchema } from "./schemas";

type CategoryRow = Database["public"]["Tables"]["categories"]["Row"];
type TopicRow = Database["public"]["Tables"]["topics"]["Row"];
type SessionRow = Database["public"]["Tables"]["practice_sessions"]["Row"];
type RecordingRow = Database["public"]["Tables"]["recordings"]["Row"];

export interface RepeatTalkCategorySummary extends CategoryRecord {
  topics: TopicRecord[];
  sessionCount: number;
  latestWpm: number | null;
  latestGain: number | null;
  lastPracticedDate: string | null;
}

export interface RepeatTalkCampOption {
  id: string;
  name: string;
  emoji: string;
  repeatTalkSettings: RepeatTalkSettings | null;
}

export interface RepeatTalkHomeData {
  categories: RepeatTalkCategorySummary[];
  activeCamps: RepeatTalkCampOption[];
  linkedCamp: RepeatTalkCampOption | null;
  aiProviders: ConfiguredAiProviders;
  userCefrLevel: CefrLevel;
}

export interface CategoryHistoryRecording {
  id: string;
  roundIndex: number;
  targetSeconds: number | null;
  durationSeconds: number;
  wpm: number | null;
  longPausesPerMin: number | null;
  fillersPerMin: number | null;
  signedAudioUrl: string | null;
}

export interface CategoryHistorySession {
  id: string;
  topic: string;
  localDate: string;
  formattedDate: string;
  createdAt: string;
  pattern: number[];
  durationSeconds: number;
  campId: string | null;
  campLabel: string | null;
  retestOfSessionId: string | null;
  comfortScore: number | null;
  // Session-level & final-round summary metrics
  wpm: number | null;
  firstRoundWpm: number | null;
  longPausesPerMin: number | null;
  fillersPerMin: number | null;
  grammarScore: number | null;
  pronScore: number | null;
  structureScore: number | null;
  rtWpmGain: number | null;
  rtPauseReduction: number | null;
  rtFillerReduction: number | null;
  rtContentRetention: number | null;
  recordings: CategoryHistoryRecording[];
}

export interface CategoryDetailData {
  category: CategoryRecord;
  topics: TopicRecord[];
  sessions: CategoryHistorySession[];
  activeCamps: RepeatTalkCampOption[];
  aiProviders: ConfiguredAiProviders;
  userCefrLevel: CefrLevel;
  charts: {
    wpm: MetricChartPoint[];
    longPausesPerMin: MetricChartPoint[];
    fillersPerMin: MetricChartPoint[];
    rtWpmGain: MetricChartPoint[];
    grammarScore: MetricChartPoint[];
    comfort: MetricChartPoint[];
  };
}

export interface FocusSessionBundle {
  session: PracticeSession;
  category: CategoryRecord | null;
  categoryTopics: TopicRecord[];
  recordings: RecordingRecord[];
  camp: { id: string; name: string; emoji: string } | null;
  aiProviders: ConfiguredAiProviders;
  retestBaseline: {
    id: string;
    topic: string;
    localDate: string;
    wpm: number | null;
  } | null;
}

function mapCategoryRow(row: CategoryRow): CategoryRecord {
  return {
    id: row.id,
    user_id: row.user_id,
    exercise_type: row.exercise_type as CategoryRecord["exercise_type"],
    name: row.name,
    icon: row.icon,
    color: row.color as CampColorKey,
    is_custom: row.is_custom,
    sort_order: row.sort_order,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function mapTopicRow(row: TopicRow): TopicRecord {
  return {
    id: row.id,
    category_id: row.category_id,
    user_id: row.user_id,
    prompt: row.prompt,
    cefr_level: row.cefr_level as CefrLevel,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function mapSessionRow(row: SessionRow): PracticeSession {
  return {
    id: row.id,
    user_id: row.user_id,
    camp_id: row.camp_id,
    exercise_type: row.exercise_type as SessionExerciseType,
    category_id: row.category_id,
    retest_of_session_id: row.retest_of_session_id,
    topic: row.topic,
    video_id: row.video_id,
    ai_clip_id: row.ai_clip_id,
    pattern: row.pattern,
    started_at: row.started_at,
    ended_at: row.ended_at,
    duration_seconds: row.duration_seconds,
    local_date: row.local_date,
    comfort_score: row.comfort_score,
    difficulty: row.difficulty,
    notes: row.notes,
    status: row.status as SessionStatus,
    points_awarded: row.points_awarded,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function mapRecordingRow(row: RecordingRow): RecordingRecord {
  return {
    id: row.id,
    session_id: row.session_id,
    user_id: row.user_id,
    round_index: row.round_index,
    target_seconds: row.target_seconds,
    audio_path: row.audio_path,
    duration_seconds: Number(row.duration_seconds),
    mime_type: row.mime_type,
    transcript: row.transcript,
    words: Array.isArray(row.words) ? (row.words as unknown as WordTiming[]) : null,
    pauses: Array.isArray(row.pauses) ? (row.pauses as unknown as PauseSegment[]) : [],
    analysis:
      row.analysis && typeof row.analysis === "object"
        ? (row.analysis as unknown as StoredRecordingAnalysis)
        : null,
    status: row.status as RecordingStatus,
    error_message: row.error_message,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function avgNumbers(values: number[]): number | null {
  if (values.length === 0) return null;
  return Math.round((values.reduce((s, v) => s + v, 0) / values.length) * 10) / 10;
}

/**
 * Loads Repeat Talk home data: 14 built-in + custom categories with topics,
 * recent stats per category, and active camps for seamless camp-task linking.
 */
export const getRepeatTalkHomeData = cache(
  async (timezone: string, userCefrLevel: CefrLevel, campIdParam?: string): Promise<RepeatTalkHomeData> => {
    const aiProviders = getConfiguredAiProviders();
    if (!isSupabaseConfigured()) {
      return {
        categories: [],
        activeCamps: [],
        linkedCamp: null,
        aiProviders,
        userCefrLevel,
      };
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        categories: [],
        activeCamps: [],
        linkedCamp: null,
        aiProviders,
        userCefrLevel,
      };
    }

    const [{ data: categoryRows }, { data: topicRows }, { data: sessionRows }, camps] =
      await Promise.all([
        supabase
          .from("categories")
          .select("*")
          .eq("exercise_type", "repeat_talk")
          .order("is_custom", { ascending: true })
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: true }),
        supabase
          .from("topics")
          .select("*")
          .order("created_at", { ascending: true }),
        supabase
          .from("practice_sessions")
          .select("id, category_id, local_date, created_at")
          .eq("user_id", user.id)
          .eq("exercise_type", "repeat_talk")
          .eq("status", "done")
          .order("created_at", { ascending: false })
          .limit(200),
        getUserCamps(timezone),
      ]);

    const sessionIds = (sessionRows ?? []).map((s) => s.id);
    const metricBySession = new Map<string, { wpms: number[]; gain: number | null }>();

    if (sessionIds.length > 0) {
      const { data: metricRows } = await supabase
        .from("metric_results")
        .select("session_id, metric_key, value")
        .eq("user_id", user.id)
        .in("session_id", sessionIds)
        .in("metric_key", ["wpm", "rt_wpm_gain"]);

      for (const m of metricRows ?? []) {
        const entry = metricBySession.get(m.session_id) ?? { wpms: [], gain: null };
        if (m.metric_key === "wpm") entry.wpms.push(Number(m.value));
        if (m.metric_key === "rt_wpm_gain") entry.gain = Number(m.value);
        metricBySession.set(m.session_id, entry);
      }
    }

    const topicsByCategory = new Map<string, TopicRecord[]>();
    for (const row of topicRows ?? []) {
      const mapped = mapTopicRow(row);
      const list = topicsByCategory.get(mapped.category_id) ?? [];
      list.push(mapped);
      topicsByCategory.set(mapped.category_id, list);
    }

    const sessionsByCategory = new Map<
      string,
      Array<{ id: string; local_date: string; created_at: string }>
    >();
    for (const s of sessionRows ?? []) {
      if (!s.category_id) continue;
      const list = sessionsByCategory.get(s.category_id) ?? [];
      list.push({ id: s.id, local_date: s.local_date, created_at: s.created_at });
      sessionsByCategory.set(s.category_id, list);
    }

    const categories: RepeatTalkCategorySummary[] = (categoryRows ?? []).map((row) => {
      const cat = mapCategoryRow(row);
      const catSessions = sessionsByCategory.get(cat.id) ?? [];
      const latest = catSessions[0] ?? null;
      const latestMetrics = latest ? metricBySession.get(latest.id) : undefined;
      const latestWpm =
        latestMetrics && latestMetrics.wpms.length > 0
          ? Math.round(Math.max(...latestMetrics.wpms))
          : null;

      return {
        ...cat,
        topics: topicsByCategory.get(cat.id) ?? [],
        sessionCount: catSessions.length,
        latestWpm,
        latestGain: latestMetrics?.gain ?? null,
        lastPracticedDate: latest?.local_date ?? null,
      };
    });

    const activeCamps: RepeatTalkCampOption[] = camps
      .filter((c) => c.effective_status === "active")
      .map((c) => {
        const rtEx = c.exercises.find((e) => e.exercise_type === "repeat_talk");
        return {
          id: c.id,
          name: c.name,
          emoji: c.emoji,
          repeatTalkSettings: rtEx?.exercise_type === "repeat_talk" ? rtEx.settings : null,
        };
      });

    const linkedCamp = campIdParam
      ? (activeCamps.find((c) => c.id === campIdParam) ?? null)
      : null;

    return {
      categories,
      activeCamps,
      linkedCamp,
      aiProviders,
      userCefrLevel,
    };
  },
);

/**
 * Loads a single Repeat Talk category page: topics, full session history with
 * signed audio URLs, Recharts time series, and Retest baselines.
 */
export const getCategoryDetailData = cache(
  async (
    categoryId: string,
    timezone: string,
    userCefrLevel: CefrLevel,
  ): Promise<CategoryDetailData | null> => {
    if (!isSupabaseConfigured()) return null;

    const parsedId = uuidParamSchema.safeParse(categoryId);
    if (!parsedId.success) return null;

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;

    const { data: catRow, error: catError } = await supabase
      .from("categories")
      .select("*")
      .eq("id", parsedId.data)
      .maybeSingle();

    if (catError || !catRow) return null;

    const [{ data: topicRows }, { data: sessionRows }, camps] = await Promise.all([
      supabase
        .from("topics")
        .select("*")
        .eq("category_id", catRow.id)
        .order("created_at", { ascending: true }),
      supabase
        .from("practice_sessions")
        .select("*")
        .eq("user_id", user.id)
        .eq("category_id", catRow.id)
        .eq("exercise_type", "repeat_talk")
        .eq("status", "done")
        .order("created_at", { ascending: false })
        .limit(60),
      getUserCamps(timezone),
    ]);

    const campLabelMap = new Map(camps.map((c) => [c.id, `${c.emoji} ${c.name}`]));
    const sessionIds = (sessionRows ?? []).map((s) => s.id);

    let recordingRows: RecordingRow[] = [];
    let metricRows: Array<{
      session_id: string;
      recording_id: string | null;
      metric_key: string;
      value: number;
    }> = [];

    if (sessionIds.length > 0) {
      const [{ data: recs }, { data: mets }] = await Promise.all([
        supabase
          .from("recordings")
          .select("*")
          .eq("user_id", user.id)
          .in("session_id", sessionIds)
          .order("round_index", { ascending: true }),
        supabase
          .from("metric_results")
          .select("session_id, recording_id, metric_key, value")
          .eq("user_id", user.id)
          .in("session_id", sessionIds),
      ]);
      recordingRows = recs ?? [];
      metricRows = (mets ?? []).map((m) => ({
        session_id: m.session_id,
        recording_id: m.recording_id,
        metric_key: m.metric_key,
        value: Number(m.value),
      }));
    }

    // Generate 1-hour private signed URLs for audio playback on the Category history page.
    const signedUrlMap = new Map<string, string | null>();
    await Promise.all(
      recordingRows.map(async (rec) => {
        if (!rec.audio_path) {
          signedUrlMap.set(rec.id, null);
          return;
        }
        const { data: signed } = await supabase.storage
          .from("recordings")
          .createSignedUrl(rec.audio_path, 3600);
        signedUrlMap.set(rec.id, signed?.signedUrl ?? null);
      }),
    );

    const recsBySession = new Map<string, RecordingRow[]>();
    for (const r of recordingRows) {
      const list = recsBySession.get(r.session_id) ?? [];
      list.push(r);
      recsBySession.set(r.session_id, list);
    }

    const metricsByRecording = new Map<string, Map<string, number>>();
    const sessionLevelMetrics = new Map<string, Map<string, number>>();
    for (const m of metricRows) {
      if (m.recording_id) {
        const recMap = metricsByRecording.get(m.recording_id) ?? new Map<string, number>();
        recMap.set(m.metric_key, m.value);
        metricsByRecording.set(m.recording_id, recMap);
      } else {
        const sessMap = sessionLevelMetrics.get(m.session_id) ?? new Map<string, number>();
        sessMap.set(m.metric_key, m.value);
        sessionLevelMetrics.set(m.session_id, sessMap);
      }
    }

    const sessions: CategoryHistorySession[] = (sessionRows ?? []).map((s) => {
      const recs = (recsBySession.get(s.id) ?? []).sort((a, b) => a.round_index - b.round_index);
      const sessMetrics = sessionLevelMetrics.get(s.id) ?? new Map<string, number>();

      const historyRecs: CategoryHistoryRecording[] = recs.map((r) => {
        const rm = metricsByRecording.get(r.id);
        return {
          id: r.id,
          roundIndex: r.round_index,
          targetSeconds: r.target_seconds,
          durationSeconds: Number(r.duration_seconds),
          wpm: rm?.get("wpm") ?? null,
          longPausesPerMin: rm?.get("long_pauses_per_min") ?? null,
          fillersPerMin: rm?.get("fillers_per_min") ?? null,
          signedAudioUrl: signedUrlMap.get(r.id) ?? null,
        };
      });

      const lastRec = historyRecs[historyRecs.length - 1];
      const firstRec = historyRecs[0];
      const grammarVals = recs
        .map((r) => metricsByRecording.get(r.id)?.get("grammar_score"))
        .filter((v): v is number => typeof v === "number");
      const pronVals = recs
        .map((r) => metricsByRecording.get(r.id)?.get("pron_score"))
        .filter((v): v is number => typeof v === "number");
      const structVals = recs
        .map((r) => metricsByRecording.get(r.id)?.get("structure_score"))
        .filter((v): v is number => typeof v === "number");
      const pauseVals = historyRecs
        .map((r) => r.longPausesPerMin)
        .filter((v): v is number => typeof v === "number");
      const fillerVals = historyRecs
        .map((r) => r.fillersPerMin)
        .filter((v): v is number => typeof v === "number");

      return {
        id: s.id,
        topic: s.topic,
        localDate: s.local_date,
        formattedDate: formatDateKeyShort(s.local_date),
        createdAt: s.created_at,
        pattern: Array.isArray(s.pattern) && s.pattern.length > 0 ? s.pattern : [4, 3, 2],
        durationSeconds: s.duration_seconds,
        campId: s.camp_id,
        campLabel: s.camp_id ? (campLabelMap.get(s.camp_id) ?? null) : null,
        retestOfSessionId: s.retest_of_session_id,
        comfortScore: s.comfort_score ?? sessMetrics.get("comfort") ?? null,
        // Use final round WPM (the peak 4/3/2 fluency output) with average fallback
        wpm: lastRec?.wpm ?? firstRec?.wpm ?? null,
        firstRoundWpm: firstRec?.wpm ?? null,
        longPausesPerMin: lastRec?.longPausesPerMin ?? avgNumbers(pauseVals),
        fillersPerMin: lastRec?.fillersPerMin ?? avgNumbers(fillerVals),
        grammarScore: avgNumbers(grammarVals),
        pronScore: avgNumbers(pronVals),
        structureScore: avgNumbers(structVals),
        rtWpmGain: sessMetrics.get("rt_wpm_gain") ?? null,
        rtPauseReduction: sessMetrics.get("rt_pause_reduction") ?? null,
        rtFillerReduction: sessMetrics.get("rt_filler_reduction") ?? null,
        rtContentRetention: sessMetrics.get("rt_content_retention") ?? null,
        recordings: historyRecs,
      };
    });

    // Chronological order (oldest → newest) for Recharts trend lines
    const chronological = sessions.slice().reverse();

    const buildSeries = (getter: (s: CategoryHistorySession) => number | null): MetricChartPoint[] =>
      chronological
        .map((s) => {
          const val = getter(s);
          if (val === null) return null;
          return {
            date: s.localDate,
            label: s.formattedDate,
            value: val,
            sessionId: s.id,
            sessionLabel: s.topic,
            campId: s.campId,
          };
        })
        .filter((p): p is NonNullable<typeof p> => p !== null);

    const activeCamps: RepeatTalkCampOption[] = camps
      .filter((c) => c.effective_status === "active")
      .map((c) => {
        const rtEx = c.exercises.find((e) => e.exercise_type === "repeat_talk");
        return {
          id: c.id,
          name: c.name,
          emoji: c.emoji,
          repeatTalkSettings: rtEx?.exercise_type === "repeat_talk" ? rtEx.settings : null,
        };
      });

    return {
      category: mapCategoryRow(catRow),
      topics: (topicRows ?? []).map(mapTopicRow),
      sessions,
      activeCamps,
      aiProviders: getConfiguredAiProviders(),
      userCefrLevel,
      charts: {
        wpm: buildSeries((s) => s.wpm),
        longPausesPerMin: buildSeries((s) => s.longPausesPerMin),
        fillersPerMin: buildSeries((s) => s.fillersPerMin),
        rtWpmGain: buildSeries((s) => s.rtWpmGain),
        grammarScore: buildSeries((s) => s.grammarScore),
        comfort: buildSeries((s) => s.comfortScore),
      },
    };
  },
);

/**
 * Loads a Repeat Talk session for the full-focus recording page (`/repeat-talk/session/[sessionId]`).
 */
export const getRepeatTalkSessionForFocus = cache(
  async (sessionId: string): Promise<FocusSessionBundle | null> => {
    if (!isSupabaseConfigured()) return null;

    const parsedId = uuidParamSchema.safeParse(sessionId);
    if (!parsedId.success) return null;

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;

    const { data: sessionRow, error } = await supabase
      .from("practice_sessions")
      .select("*")
      .eq("id", parsedId.data)
      .eq("user_id", user.id)
      .eq("exercise_type", "repeat_talk")
      .maybeSingle();

    if (error || !sessionRow) return null;

    const [catRes, topicsRes, recRes, campRes, baselineRes] = await Promise.all([
      sessionRow.category_id
        ? supabase.from("categories").select("*").eq("id", sessionRow.category_id).maybeSingle()
        : Promise.resolve({ data: null }),
      sessionRow.category_id
        ? supabase
            .from("topics")
            .select("*")
            .eq("category_id", sessionRow.category_id)
            .order("created_at", { ascending: true })
        : Promise.resolve({ data: [] as TopicRow[] }),
      supabase
        .from("recordings")
        .select("*")
        .eq("session_id", sessionRow.id)
        .eq("user_id", user.id)
        .order("round_index", { ascending: true }),
      sessionRow.camp_id
        ? supabase
            .from("camps")
            .select("id, name, emoji")
            .eq("id", sessionRow.camp_id)
            .eq("user_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      sessionRow.retest_of_session_id
        ? supabase
            .from("practice_sessions")
            .select("id, topic, local_date")
            .eq("id", sessionRow.retest_of_session_id)
            .eq("user_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    let baselineWpm: number | null = null;
    if (baselineRes.data) {
      const { data: baseMetrics } = await supabase
        .from("metric_results")
        .select("value")
        .eq("session_id", baselineRes.data.id)
        .eq("metric_key", "wpm");
      const vals = (baseMetrics ?? []).map((m) => Number(m.value));
      if (vals.length > 0) {
        baselineWpm = Math.round(vals[vals.length - 1]!);
      }
    }

    return {
      session: mapSessionRow(sessionRow),
      category: catRes.data ? mapCategoryRow(catRes.data) : null,
      categoryTopics: (topicsRes.data ?? []).map(mapTopicRow),
      recordings: (recRes.data ?? []).map(mapRecordingRow),
      camp: campRes.data
        ? { id: campRes.data.id, name: campRes.data.name, emoji: campRes.data.emoji }
        : null,
      aiProviders: getConfiguredAiProviders(),
      retestBaseline: baselineRes.data
        ? {
            id: baselineRes.data.id,
            topic: baselineRes.data.topic,
            localDate: baselineRes.data.local_date,
            wpm: baselineWpm,
          }
        : null,
    };
  },
);
