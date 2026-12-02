"use server";

import { revalidatePath } from "next/cache";
import { awardGamificationForSession } from "@/features/gamification/engine";
import { getLocalToday } from "@/lib/date/tz";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Database, Json } from "@/types/database";
import type { GamificationRewardSummary, TranscriptCue, VideoRecord } from "@/types/domain";
import {
  extractYouTubeId,
  getYouTubeThumbnailUrl,
  parseIso8601Duration,
  parseTranscriptText,
} from "./lib/youtube";
import { fetchYouTubeTranscript } from "./lib/youtube-transcript";
import { mapVideoRow } from "./queries";
import {
  addVideoSchema,
  aiClipIdSchema,
  autosaveShadowingSchema,
  completeShadowingSessionSchema,
  lookupYouTubeSchema,
  updateVideoTranscriptSchema,
  videoIdSchema,
  type AddVideoInput,
  type AutosaveShadowingInput,
  type CompleteShadowingSessionInput,
} from "./schemas";

export interface ShadowingActionResult<T = undefined> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface YouTubeLookupMetadata {
  youtubeId: string;
  title: string;
  channel: string;
  thumbnailUrl: string;
  durationSeconds: number;
  transcriptCues: TranscriptCue[];
  transcriptSource: "manual" | "auto" | "none";
  transcriptLanguage: string | null;
}

/**
 * Fetches real YouTube video metadata via the official YouTube oEmbed endpoint,
 * automatically retrieves publicly available captions (with word-level timings when
 * present), and enriches exact duration via InnerTube / YouTube Data API v3.
 */
export async function lookupYouTubeMetadataAction(
  url: string,
): Promise<ShadowingActionResult<YouTubeLookupMetadata>> {
  const parsed = lookupYouTubeSchema.safeParse({ url });
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid YouTube URL.",
    };
  }

  const youtubeId = extractYouTubeId(parsed.data.url);
  if (!youtubeId) {
    return { success: false, error: "Could not extract a valid 11-character YouTube video ID." };
  }

  const watchUrl = `https://www.youtube.com/watch?v=${youtubeId}`;
  let title = "";
  let channel = "";
  let thumbnailUrl = getYouTubeThumbnailUrl(youtubeId);
  let durationSeconds = 0;

  const [oembedOutcome, transcriptOutcome] = await Promise.all([
    fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`, {
      cache: "no-store",
    }).catch(() => null),
    fetchYouTubeTranscript(youtubeId).catch(() => ({
      cues: [] as TranscriptCue[],
      durationSeconds: 0,
      languageCode: null,
      source: "none" as const,
    })),
  ]);

  if (!oembedOutcome) {
    return {
      success: false,
      error: "Could not reach YouTube oEmbed right now. You can still enter the title manually.",
    };
  }

  if (!oembedOutcome.ok) {
    return {
      success: false,
      error: "That YouTube video could not be found or embedding is disabled by the creator.",
    };
  }

  try {
    const oembed = (await oembedOutcome.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };

    title = (oembed.title ?? "").trim();
    channel = (oembed.author_name ?? "").trim();
    thumbnailUrl = (oembed.thumbnail_url ?? thumbnailUrl).trim();
  } catch {
    return {
      success: false,
      error: "Could not parse YouTube metadata. You can still enter the title manually.",
    };
  }

  if (transcriptOutcome.durationSeconds > 0) {
    durationSeconds = transcriptOutcome.durationSeconds;
  }

  const ytApiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (ytApiKey && durationSeconds === 0) {
    try {
      const apiRes = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=contentDetails,snippet&id=${encodeURIComponent(
          youtubeId,
        )}&key=${encodeURIComponent(ytApiKey)}`,
        { cache: "no-store" },
      );
      if (apiRes.ok) {
        const json = (await apiRes.json()) as {
          items?: Array<{
            contentDetails?: { duration?: string };
            snippet?: { title?: string; channelTitle?: string };
          }>;
        };
        const item = json.items?.[0];
        if (item?.contentDetails?.duration) {
          durationSeconds = parseIso8601Duration(item.contentDetails.duration);
        }
        if (!title && item?.snippet?.title) {
          title = item.snippet.title.trim();
        }
        if (!channel && item?.snippet?.channelTitle) {
          channel = item.snippet.channelTitle.trim();
        }
      }
    } catch {
      // Non-fatal: oEmbed metadata already succeeded.
    }
  }

  return {
    success: true,
    data: {
      youtubeId,
      title,
      channel,
      thumbnailUrl,
      durationSeconds,
      transcriptCues: transcriptOutcome.cues,
      transcriptSource: transcriptOutcome.source,
      transcriptLanguage: transcriptOutcome.languageCode,
    },
  };
}

/**
 * Adds a user-provided YouTube video to the user's shadowing library.
 */
export async function addVideoAction(
  input: AddVideoInput,
): Promise<ShadowingActionResult<VideoRecord>> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const parsed = addVideoSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid video details." };
  }

  const youtubeId = extractYouTubeId(parsed.data.urlOrId);
  if (!youtubeId) {
    return { success: false, error: "Invalid YouTube URL or video ID." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Please sign in to add videos." };
  }

  const transcriptCues =
    parsed.data.transcriptCues && parsed.data.transcriptCues.length > 0
      ? parsed.data.transcriptCues
      : parseTranscriptText(parsed.data.transcriptRaw, parsed.data.durationSeconds);
  const thumbnailUrl = parsed.data.thumbnailUrl || getYouTubeThumbnailUrl(youtubeId);

  const { data, error } = await supabase
    .from("videos")
    .insert({
      user_id: user.id,
      youtube_id: youtubeId,
      title: parsed.data.title,
      channel: parsed.data.channel,
      thumbnail_url: thumbnailUrl,
      duration_seconds: parsed.data.durationSeconds,
      cefr_level: parsed.data.cefrLevel,
      category: parsed.data.category,
      accent: parsed.data.accent,
      transcript: transcriptCues as unknown as Json,
    })
    .select("*")
    .single();

  if (error || !data) {
    if (error?.code === "23505") {
      return { success: false, error: "You already added this YouTube video to your library." };
    }
    return { success: false, error: error?.message ?? "Could not add video." };
  }

  revalidatePath("/shadowing");
  return { success: true, data: mapVideoRow(data) };
}

/**
 * Updates the pasted/synced transcript on a user-owned video.
 */
export async function updateVideoTranscriptAction(input: {
  videoId: string;
  transcriptRaw: string;
  durationSeconds?: number;
}): Promise<ShadowingActionResult<{ cueCount: number }>> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const parsed = updateVideoTranscriptSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid transcript." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Unauthorized." };

  const cues = parseTranscriptText(parsed.data.transcriptRaw, parsed.data.durationSeconds ?? 0);

  const { error } = await supabase
    .from("videos")
    .update({ transcript: cues as unknown as Json })
    .eq("id", parsed.data.videoId)
    .eq("user_id", user.id);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath(`/shadowing/video/${parsed.data.videoId}`);
  return { success: true, data: { cueCount: cues.length } };
}

/**
 * Automatically fetches YouTube captions (with word-level timings when available)
 * for an already-linked user video and saves them to `videos.transcript`.
 */
export async function fetchVideoTranscriptAction(videoId: string): Promise<
  ShadowingActionResult<{
    cues: TranscriptCue[];
    durationSeconds: number;
    source: "manual" | "auto" | "none";
    languageCode: string | null;
  }>
> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const parsedId = videoIdSchema.safeParse(videoId);
  if (!parsedId.success) {
    return { success: false, error: "Invalid video ID." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Unauthorized." };

  const { data: video, error: lookupErr } = await supabase
    .from("videos")
    .select("id, user_id, youtube_id, duration_seconds")
    .eq("id", parsedId.data)
    .maybeSingle();

  if (lookupErr || !video) {
    return { success: false, error: "Video not found." };
  }

  const fetched = await fetchYouTubeTranscript(video.youtube_id);
  if (fetched.cues.length === 0) {
    return {
      success: false,
      error:
        "No YouTube captions were found for this video. You can paste a transcript manually instead.",
    };
  }

  // Persist to DB when the user owns this video
  if (video.user_id === user.id) {
    const updatePayload: Database["public"]["Tables"]["videos"]["Update"] = {
      transcript: fetched.cues as unknown as Json,
    };
    if (video.duration_seconds === 0 && fetched.durationSeconds > 0) {
      updatePayload.duration_seconds = fetched.durationSeconds;
    }

    const { error: updateErr } = await supabase
      .from("videos")
      .update(updatePayload)
      .eq("id", video.id)
      .eq("user_id", user.id);

    if (updateErr) {
      return { success: false, error: updateErr.message };
    }

    revalidatePath(`/shadowing/video/${video.id}`);
    revalidatePath("/shadowing");
  }

  return {
    success: true,
    data: {
      cues: fetched.cues,
      durationSeconds: fetched.durationSeconds || video.duration_seconds,
      source: fetched.source,
      languageCode: fetched.languageCode,
    },
  };
}

/**
 * Deletes a user-owned video from the Shadowing library.
 */
export async function deleteVideoAction(videoId: string): Promise<ShadowingActionResult> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const parsedId = videoIdSchema.safeParse(videoId);
  if (!parsedId.success) {
    return { success: false, error: "Invalid video ID." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Unauthorized." };

  const { error } = await supabase
    .from("videos")
    .delete()
    .eq("id", parsedId.data)
    .eq("user_id", user.id);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/shadowing");
  return { success: true };
}

/**
 * Deletes an AI-generated shadowing clip and its private audio file from `ai-audio`.
 */
export async function deleteAiClipAction(clipId: string): Promise<ShadowingActionResult> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const parsedId = aiClipIdSchema.safeParse(clipId);
  if (!parsedId.success) {
    return { success: false, error: "Invalid AI clip ID." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Unauthorized." };

  const { data: clip } = await supabase
    .from("ai_clips")
    .select("audio_path")
    .eq("id", parsedId.data)
    .eq("user_id", user.id)
    .maybeSingle();

  if (clip?.audio_path) {
    await supabase.storage.from("ai-audio").remove([clip.audio_path]).catch(() => undefined);
  }

  const { error } = await supabase
    .from("ai_clips")
    .delete()
    .eq("id", parsedId.data)
    .eq("user_id", user.id);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/shadowing/ai");
  revalidatePath("/shadowing");
  return { success: true };
}

/**
 * Shared internal helper that upserts a shadowing `practice_sessions` row,
 * syncs `shadow_minutes` + `shadow_reps` in `metric_results`, and updates `user_stats`
 * idempotently using exact delta seconds (never double-counting across 15s autosaves).
 */
export async function persistShadowingProgress(
  input: AutosaveShadowingInput & {
    comfortScore?: number | null;
    difficulty?: number | null;
    notes?: string;
    markDone?: boolean;
    isAutosaveTick?: boolean;
  },
): Promise<
  ShadowingActionResult<{
    sessionId: string;
    durationSeconds: number;
    gamification?: GamificationRewardSummary | null;
  }>
> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { success: false, error: "Unauthorized." };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("id", user.id)
    .maybeSingle();

  const localDate = getLocalToday(profile?.timezone || "UTC");
  const nextDuration = Math.max(1, Math.round(input.durationSeconds));

  let sessionId = input.sessionId ?? null;
  let previousDuration = 0;
  let isNewSession = false;
  let effectiveCampId = input.campId ?? null;
  let effectiveLocalDate = localDate;

  if (sessionId) {
    const { data: existing } = await supabase
      .from("practice_sessions")
      .select("id, duration_seconds, camp_id, local_date, status")
      .eq("id", sessionId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (existing) {
      previousDuration = Math.max(0, existing.duration_seconds);
      effectiveCampId = input.campId !== undefined ? input.campId : existing.camp_id;
      effectiveLocalDate = existing.local_date;
      const clampedDuration = Math.max(previousDuration, nextDuration);

      const updatePayload: Database["public"]["Tables"]["practice_sessions"]["Update"] = {
        duration_seconds: clampedDuration,
        ended_at: new Date().toISOString(),
        status: input.markDone || clampedDuration >= 10 ? "done" : existing.status,
      };
      if (input.comfortScore !== undefined && input.comfortScore !== null) {
        updatePayload.comfort_score = input.comfortScore;
      }
      if (input.difficulty !== undefined && input.difficulty !== null) {
        updatePayload.difficulty = input.difficulty;
      }
      if (input.notes !== undefined) {
        updatePayload.notes = input.notes;
      }

      const { error: updateErr } = await supabase
        .from("practice_sessions")
        .update(updatePayload)
        .eq("id", existing.id)
        .eq("user_id", user.id);

      if (updateErr) {
        return { success: false, error: updateErr.message };
      }
    } else {
      sessionId = null;
    }
  }

  if (!sessionId) {
    isNewSession = true;
    const { data: created, error: insertErr } = await supabase
      .from("practice_sessions")
      .insert({
        user_id: user.id,
        camp_id: effectiveCampId,
        exercise_type: "shadowing",
        video_id: input.videoId ?? null,
        ai_clip_id: input.aiClipId ?? null,
        topic: input.topic,
        duration_seconds: nextDuration,
        local_date: localDate,
        ended_at: new Date().toISOString(),
        comfort_score: input.comfortScore ?? null,
        difficulty: input.difficulty ?? null,
        notes: input.notes ?? "",
        status: input.markDone || nextDuration >= 10 ? "done" : "in_progress",
      })
      .select("id")
      .single();

    if (insertErr || !created) {
      return { success: false, error: insertErr?.message ?? "Could not save shadowing session." };
    }
    sessionId = created.id;
  }

  const finalDuration = Math.max(previousDuration, nextDuration);
  const deltaSeconds = Math.max(0, finalDuration - previousDuration);
  const shadowMinutes = Math.round((finalDuration / 60) * 100) / 100;

  // Idempotently replace session-level shadowing metrics (recording_id is null).
  const metricKeysToSync = ["shadow_minutes", "shadow_reps"];
  const rowsToInsert = [
    {
      recording_id: null,
      session_id: sessionId,
      user_id: user.id,
      camp_id: effectiveCampId,
      metric_key: "shadow_minutes",
      value: shadowMinutes,
      local_date: effectiveLocalDate,
      exercise_type: "shadowing",
    },
    {
      recording_id: null,
      session_id: sessionId,
      user_id: user.id,
      camp_id: effectiveCampId,
      metric_key: "shadow_reps",
      value: Math.max(0, input.reps),
      local_date: effectiveLocalDate,
      exercise_type: "shadowing",
    },
  ];

  if (input.comfortScore !== undefined && input.comfortScore !== null) {
    metricKeysToSync.push("comfort");
    rowsToInsert.push({
      recording_id: null,
      session_id: sessionId,
      user_id: user.id,
      camp_id: effectiveCampId,
      metric_key: "comfort",
      value: input.comfortScore,
      local_date: effectiveLocalDate,
      exercise_type: "shadowing",
    });
  }

  if (input.difficulty !== undefined && input.difficulty !== null) {
    metricKeysToSync.push("difficulty");
    rowsToInsert.push({
      recording_id: null,
      session_id: sessionId,
      user_id: user.id,
      camp_id: effectiveCampId,
      metric_key: "difficulty",
      value: input.difficulty,
      local_date: effectiveLocalDate,
      exercise_type: "shadowing",
    });
  }

  await supabase
    .from("metric_results")
    .delete()
    .eq("session_id", sessionId)
    .is("recording_id", null)
    .in("metric_key", metricKeysToSync);

  await supabase.from("metric_results").insert(rowsToInsert);

  // Delta-update user_stats so repeated 15s autosaves never inflate counters.
  if (isNewSession || deltaSeconds > 0) {
    try {
      const admin = createAdminClient();
      const { data: stats } = await admin
        .from("user_stats")
        .select("total_sessions, total_practice_seconds")
        .eq("user_id", user.id)
        .maybeSingle();

      if (stats) {
        await admin
          .from("user_stats")
          .update({
            total_sessions: stats.total_sessions + (isNewSession ? 1 : 0),
            total_practice_seconds: stats.total_practice_seconds + deltaSeconds,
          })
          .eq("user_id", user.id);
      }
    } catch {
      // Non-fatal if service role key is unavailable.
    }
  }

  let gamification: GamificationRewardSummary | null = null;
  if (input.markDone || finalDuration >= 10) {
    gamification = await awardGamificationForSession({
      userId: user.id,
      sessionId,
      localDate: effectiveLocalDate,
      durationSeconds: finalDuration,
      campId: effectiveCampId,
      exerciseType: "shadowing",
      isAutosaveTick: input.isAutosaveTick,
    });
  }

  return {
    success: true,
    data: {
      sessionId,
      durationSeconds: finalDuration,
      gamification,
    },
  };
}

/**
 * Called every 15 seconds by `<ShadowTimer>` to persist shadowing time cleanly.
 */
export async function autosaveShadowingProgressAction(
  input: AutosaveShadowingInput,
): Promise<
  ShadowingActionResult<{
    sessionId: string;
    durationSeconds: number;
    gamification?: GamificationRewardSummary | null;
  }>
> {
  const parsed = autosaveShadowingSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid timer payload." };
  }

  return persistShadowingProgress({
    ...parsed.data,
    markDone: parsed.data.durationSeconds >= 10,
    isAutosaveTick: true,
  });
}

/**
 * Finalizes a shadowing session with optional comfort (1–5), difficulty (1–5), and notes.
 */
export async function completeShadowingSessionAction(
  input: CompleteShadowingSessionInput,
): Promise<
  ShadowingActionResult<{
    sessionId: string;
    durationSeconds: number;
    gamification?: GamificationRewardSummary | null;
  }>
> {
  const parsed = completeShadowingSessionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid session completion details.",
    };
  }

  const res = await persistShadowingProgress({
    ...parsed.data,
    markDone: true,
    isAutosaveTick: false,
  });

  if (res.success) {
    revalidatePath("/", "layout");
    revalidatePath("/today");
    revalidatePath("/shadowing");
    revalidatePath("/camps");
    revalidatePath("/progress");
    if (res.data?.sessionId) {
      revalidatePath(`/sessions/${res.data.sessionId}`);
    }
  }

  return res;
}
