import { cache } from "react";
import { getUserCamps } from "@/features/camps/queries";
import { getUserEquippedAndCredits } from "@/features/gamification/queries";
import { getConfiguredAiProviders, type ConfiguredAiProviders } from "@/lib/ai/models";
import { getLocalToday } from "@/lib/date/tz";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import {
  CEFR_LEVELS,
  SHADOWING_ACCENTS,
  type AiClipRecord,
  type AiClipWordTiming,
  type CefrLevel,
  type ShadowingAccent,
  type ShadowingSettings,
  type TranscriptCue,
  type VideoRecord,
} from "@/types/domain";
import { AI_TTS_DAILY_FREE_QUOTA } from "./constants";
import { videoIdSchema } from "./schemas";

type VideoRow = Database["public"]["Tables"]["videos"]["Row"];
type AiClipRow = Database["public"]["Tables"]["ai_clips"]["Row"];

export interface ShadowingActiveCampOption {
  id: string;
  name: string;
  emoji: string;
  shadowingSettings: ShadowingSettings | null;
}

export interface VideoWithPracticeMeta extends VideoRecord {
  practiced: boolean;
  practiceCount: number;
  lastPracticedDate: string | null;
  totalShadowSeconds: number;
}

export interface ShadowingLibraryData {
  videos: VideoWithPracticeMeta[];
  todayShadowingSeconds: number;
  dailyTargetMinutes: number;
  activeCamps: ShadowingActiveCampOption[];
  linkedCamp: ShadowingActiveCampOption | null;
  aiClipsCount: number;
  userCefrLevel: CefrLevel;
  youtubeSearchEnabled: boolean;
  schemaPending: boolean;
}

export interface ShadowingRecentSession {
  id: string;
  localDate: string;
  durationSeconds: number;
  comfortScore: number | null;
  difficulty: number | null;
  hasRecording: boolean;
}

export interface ShadowingVideoPageData {
  video: VideoRecord;
  isOwner: boolean;
  todayShadowingSeconds: number;
  dailyTargetMinutes: number;
  activeCamps: ShadowingActiveCampOption[];
  linkedCamp: ShadowingActiveCampOption | null;
  aiProviders: ConfiguredAiProviders;
  recentSessions: ShadowingRecentSession[];
}

export interface AiShadowingPageData {
  clips: AiClipRecord[];
  dailyQuotaUsed: number;
  dailyQuotaLimit: number;
  shopAiCredits: number;
  todayShadowingSeconds: number;
  dailyTargetMinutes: number;
  activeCamps: ShadowingActiveCampOption[];
  linkedCamp: ShadowingActiveCampOption | null;
  userCefrLevel: CefrLevel;
  aiProviders: ConfiguredAiProviders;
  schemaPending: boolean;
}

function toCefr(value: string): CefrLevel {
  return (CEFR_LEVELS as readonly string[]).includes(value) ? (value as CefrLevel) : "B1";
}

function toAccent(value: string): ShadowingAccent {
  return (SHADOWING_ACCENTS as readonly string[]).includes(value)
    ? (value as ShadowingAccent)
    : "US";
}

function parseTranscriptJson(raw: unknown): TranscriptCue[] {
  if (!Array.isArray(raw)) return [];
  const cues: TranscriptCue[] = [];
  for (const item of raw) {
    if (
      item &&
      typeof item === "object" &&
      typeof (item as { start?: unknown }).start === "number" &&
      typeof (item as { end?: unknown }).end === "number" &&
      typeof (item as { text?: unknown }).text === "string"
    ) {
      const rawWords = (item as { words?: unknown }).words;
      const words = Array.isArray(rawWords)
        ? rawWords
            .filter(
              (w): w is { w: string; start: number; end: number } =>
                Boolean(w) &&
                typeof w === "object" &&
                typeof (w as { w?: unknown }).w === "string" &&
                typeof (w as { start?: unknown }).start === "number" &&
                typeof (w as { end?: unknown }).end === "number",
            )
            .map((w) => ({ w: w.w, start: w.start, end: w.end }))
        : undefined;

      cues.push({
        start: (item as { start: number }).start,
        end: (item as { end: number }).end,
        text: (item as { text: string }).text,
        ...(words && words.length > 0 ? { words } : {}),
      });
    }
  }
  return cues;
}

function parseWordTimingsJson(raw: unknown): AiClipWordTiming[] {
  if (!Array.isArray(raw)) return [];
  const result: AiClipWordTiming[] = [];
  for (const item of raw) {
    if (
      item &&
      typeof item === "object" &&
      typeof (item as { w?: unknown }).w === "string" &&
      typeof (item as { start?: unknown }).start === "number" &&
      typeof (item as { end?: unknown }).end === "number"
    ) {
      result.push({
        w: (item as { w: string }).w,
        start: (item as { start: number }).start,
        end: (item as { end: number }).end,
        sentenceIndex:
          typeof (item as { sentenceIndex?: unknown }).sentenceIndex === "number"
            ? (item as { sentenceIndex: number }).sentenceIndex
            : 0,
      });
    }
  }
  return result;
}

export function mapVideoRow(row: VideoRow): VideoRecord {
  return {
    id: row.id,
    user_id: row.user_id,
    youtube_id: row.youtube_id,
    title: row.title,
    channel: row.channel,
    thumbnail_url: row.thumbnail_url,
    duration_seconds: row.duration_seconds,
    cefr_level: toCefr(row.cefr_level),
    category: row.category,
    accent: toAccent(row.accent),
    transcript: parseTranscriptJson(row.transcript),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function mapAiClipRow(row: AiClipRow, signedAudioUrl: string | null): AiClipRecord {
  return {
    id: row.id,
    user_id: row.user_id,
    topic: row.topic,
    cefr_level: toCefr(row.cefr_level),
    accent: toAccent(row.accent),
    voice: row.voice,
    speed: Number(row.speed) || 1,
    script: row.script,
    audio_path: row.audio_path,
    duration_seconds: Number(row.duration_seconds) || 0,
    word_timings: parseWordTimingsJson(row.word_timings),
    created_at: row.created_at,
    updated_at: row.updated_at,
    signed_audio_url: signedAudioUrl,
  };
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /does not exist|schema cache/i.test(error.message ?? "")
  );
}

async function resolveShadowingContext(campIdParam?: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone, cefr_level, daily_goal_minutes")
    .eq("id", user.id)
    .maybeSingle();

  const timezone = profile?.timezone || "UTC";
  const localToday = getLocalToday(timezone);
  const userCefrLevel = toCefr(profile?.cefr_level ?? "B1");
  const profileDailyGoal = profile?.daily_goal_minutes ?? 15;

  const camps = await getUserCamps(timezone);
  const activeCamps: ShadowingActiveCampOption[] = camps
    .filter((c) => c.effective_status === "active")
    .map((c) => {
      const sh = c.exercises.find((e) => e.exercise_type === "shadowing");
      return {
        id: c.id,
        name: c.name,
        emoji: c.emoji,
        shadowingSettings: sh?.exercise_type === "shadowing" ? sh.settings : null,
      };
    });

  const linkedCamp =
    (campIdParam ? activeCamps.find((c) => c.id === campIdParam) : null) ??
    activeCamps.find((c) => c.shadowingSettings !== null) ??
    activeCamps[0] ??
    null;

  const dailyTargetMinutes = linkedCamp?.shadowingSettings?.dailyMinutes ?? profileDailyGoal;

  // Sum today's shadowing seconds (if linked to a camp, scope to that camp or total shadowing)
  const { data: todayRows } = await supabase
    .from("practice_sessions")
    .select("duration_seconds, camp_id")
    .eq("user_id", user.id)
    .eq("exercise_type", "shadowing")
    .eq("local_date", localToday)
    .in("status", ["done", "in_progress", "processing"]);

  const todayShadowingSeconds = (todayRows ?? []).reduce(
    (sum, r) => sum + Math.max(0, r.duration_seconds),
    0,
  );

  return {
    supabase,
    user,
    timezone,
    localToday,
    userCefrLevel,
    dailyTargetMinutes,
    activeCamps,
    linkedCamp,
    todayShadowingSeconds,
  };
}

/**
 * Loads the Shadowing library (user + global videos, practiced badges, today's minutes, camp link).
 */
export const getShadowingLibraryData = cache(
  async (campIdParam?: string): Promise<ShadowingLibraryData | null> => {
    if (!isSupabaseConfigured()) return null;

    const ctx = await resolveShadowingContext(campIdParam);
    if (!ctx) return null;

    const [videosRes, practicedRes, aiClipsCountRes] = await Promise.all([
      ctx.supabase
        .from("videos")
        .select("*")
        .order("created_at", { ascending: false }),
      ctx.supabase
        .from("practice_sessions")
        .select("video_id, local_date, duration_seconds")
        .eq("user_id", ctx.user.id)
        .eq("exercise_type", "shadowing")
        .not("video_id", "is", null),
      ctx.supabase
        .from("ai_clips")
        .select("id", { count: "exact", head: true })
        .eq("user_id", ctx.user.id),
    ]);

    if (isMissingTableError(videosRes.error)) {
      return {
        videos: [],
        todayShadowingSeconds: ctx.todayShadowingSeconds,
        dailyTargetMinutes: ctx.dailyTargetMinutes,
        activeCamps: ctx.activeCamps,
        linkedCamp: ctx.linkedCamp,
        aiClipsCount: 0,
        userCefrLevel: ctx.userCefrLevel,
        youtubeSearchEnabled: Boolean(process.env.YOUTUBE_API_KEY?.trim()),
        schemaPending: true,
      };
    }

    const practiceMap = new Map<
      string,
      { count: number; lastDate: string | null; totalSeconds: number }
    >();

    for (const row of practicedRes.data ?? []) {
      if (!row.video_id) continue;
      const existing = practiceMap.get(row.video_id) ?? {
        count: 0,
        lastDate: null,
        totalSeconds: 0,
      };
      existing.count += 1;
      existing.totalSeconds += Math.max(0, row.duration_seconds);
      if (!existing.lastDate || row.local_date > existing.lastDate) {
        existing.lastDate = row.local_date;
      }
      practiceMap.set(row.video_id, existing);
    }

    const videos: VideoWithPracticeMeta[] = (videosRes.data ?? []).map((row) => {
      const mapped = mapVideoRow(row);
      const stats = practiceMap.get(row.id);
      return {
        ...mapped,
        practiced: Boolean(stats && stats.count > 0),
        practiceCount: stats?.count ?? 0,
        lastPracticedDate: stats?.lastDate ?? null,
        totalShadowSeconds: stats?.totalSeconds ?? 0,
      };
    });

    return {
      videos,
      todayShadowingSeconds: ctx.todayShadowingSeconds,
      dailyTargetMinutes: ctx.dailyTargetMinutes,
      activeCamps: ctx.activeCamps,
      linkedCamp: ctx.linkedCamp,
      aiClipsCount: aiClipsCountRes.count ?? 0,
      userCefrLevel: ctx.userCefrLevel,
      youtubeSearchEnabled: Boolean(process.env.YOUTUBE_API_KEY?.trim()),
      schemaPending: false,
    };
  },
);

/**
 * Loads a single video for the `/shadowing/video/[videoId]` player page.
 */
export const getShadowingVideoData = cache(
  async (videoId: string, campIdParam?: string): Promise<ShadowingVideoPageData | null> => {
    if (!isSupabaseConfigured()) return null;
    if (!videoIdSchema.safeParse(videoId).success) return null;

    const ctx = await resolveShadowingContext(campIdParam);
    if (!ctx) return null;

    const { data: videoRow, error } = await ctx.supabase
      .from("videos")
      .select("*")
      .eq("id", videoId)
      .maybeSingle();

    if (error || !videoRow) return null;

    const { data: sessionRows } = await ctx.supabase
      .from("practice_sessions")
      .select("id, local_date, duration_seconds, comfort_score, difficulty, recordings(id)")
      .eq("user_id", ctx.user.id)
      .eq("video_id", videoRow.id)
      .order("created_at", { ascending: false })
      .limit(5);

    const recentSessions: ShadowingRecentSession[] = (sessionRows ?? []).map((s) => ({
      id: s.id,
      localDate: s.local_date,
      durationSeconds: s.duration_seconds,
      comfortScore: s.comfort_score,
      difficulty: s.difficulty,
      hasRecording: Array.isArray(s.recordings) && s.recordings.length > 0,
    }));

    return {
      video: mapVideoRow(videoRow),
      isOwner: videoRow.user_id === ctx.user.id,
      todayShadowingSeconds: ctx.todayShadowingSeconds,
      dailyTargetMinutes: ctx.dailyTargetMinutes,
      activeCamps: ctx.activeCamps,
      linkedCamp: ctx.linkedCamp,
      aiProviders: getConfiguredAiProviders(),
      recentSessions,
    };
  },
);

/**
 * Loads the AI 1-minute voice studio (`/shadowing/ai`), user's saved clips with signed URLs,
 * and today's daily TTS quota usage.
 */
export const getAiShadowingPageData = cache(
  async (campIdParam?: string): Promise<AiShadowingPageData | null> => {
    if (!isSupabaseConfigured()) return null;

    const ctx = await resolveShadowingContext(campIdParam);
    if (!ctx) return null;

    const [clipsRes, usageRes, equippedState] = await Promise.all([
      ctx.supabase
        .from("ai_clips")
        .select("*")
        .eq("user_id", ctx.user.id)
        .order("created_at", { ascending: false })
        .limit(40),
      ctx.supabase
        .from("ai_usage")
        .select("count")
        .eq("user_id", ctx.user.id)
        .eq("local_date", ctx.localToday)
        .eq("kind", "tts")
        .maybeSingle(),
      getUserEquippedAndCredits(ctx.user.id),
    ]);

    if (isMissingTableError(clipsRes.error)) {
      return {
        clips: [],
        dailyQuotaUsed: 0,
        dailyQuotaLimit: AI_TTS_DAILY_FREE_QUOTA,
        shopAiCredits: equippedState.aiVoiceCredits,
        todayShadowingSeconds: ctx.todayShadowingSeconds,
        dailyTargetMinutes: ctx.dailyTargetMinutes,
        activeCamps: ctx.activeCamps,
        linkedCamp: ctx.linkedCamp,
        userCefrLevel: ctx.userCefrLevel,
        aiProviders: getConfiguredAiProviders(),
        schemaPending: true,
      };
    }

    const clipsWithUrls = await Promise.all(
      (clipsRes.data ?? []).map(async (row) => {
        let signedUrl: string | null = null;
        if (row.audio_path) {
          const { data: signed } = await ctx.supabase.storage
            .from("ai-audio")
            .createSignedUrl(row.audio_path, 3600);
          signedUrl = signed?.signedUrl ?? null;
        }
        return mapAiClipRow(row, signedUrl);
      }),
    );

    return {
      clips: clipsWithUrls,
      dailyQuotaUsed: usageRes.data?.count ?? 0,
      dailyQuotaLimit: AI_TTS_DAILY_FREE_QUOTA,
      shopAiCredits: equippedState.aiVoiceCredits,
      todayShadowingSeconds: ctx.todayShadowingSeconds,
      dailyTargetMinutes: ctx.dailyTargetMinutes,
      activeCamps: ctx.activeCamps,
      linkedCamp: ctx.linkedCamp,
      userCefrLevel: ctx.userCefrLevel,
      aiProviders: getConfiguredAiProviders(),
      schemaPending: false,
    };
  },
);
