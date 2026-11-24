import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { ALLOWED_UPLOAD_MIME_TYPES, MAX_RECORDING_BYTES } from "@/features/evaluation/schemas";
import { awardMistakeMasteredPoints } from "@/features/gamification/engine";
import { applyDrillAttemptToMastery } from "@/features/mistakes/lib/mastery";
import { evaluateDrillMetadataSchema, mistakeIdSchema } from "@/features/mistakes/schemas";
import { AiConfigError, AiQuotaError, getDefaultAiProviderMode } from "@/lib/ai/models";
import { evaluateDrillAttemptWithFallback } from "@/lib/ai/providers/mistake-drill";
import { transcribeWithFallback } from "@/lib/ai/providers/stt";
import { getAudioFileExtension, normalizeAudioMimeType } from "@/lib/audio/recorder";
import { calculateFillerMetrics, calculatePauseMetrics, countSpokenWords } from "@/lib/metrics";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import {
  DEFAULT_FILLER_WORDS,
  LONG_PAUSE_DEFAULT_MS,
  type GamificationRewardSummary,
  type MistakeStatus,
  type MistakeType,
} from "@/types/domain";

export const maxDuration = 60;

interface RouteContext {
  params: Promise<{ mistakeId: string }>;
}

/**
 * POST /api/mistakes/[mistakeId]/evaluate-drill
 * Receives a spoken drill audio recording + item metadata:
 * 1. Uploads audio to private `recordings` bucket (`{userId}/drills/{mistakeId}/{attemptId}.{ext}`).
 * 2. Runs verbatim STT (Gemini / Groq / Deepgram fallback).
 * 3. Evaluates spoken response against the targeted mistake & objective pause/filler metrics.
 * 4. Inserts `drill_attempts` row and advances mastery state (`open -> practicing -> mastered`).
 * 5. Awards +30 points via `awardMistakeMasteredPoints` if newly mastered.
 */
export async function POST(request: Request, context: RouteContext) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }

  const { mistakeId } = await context.params;
  const parsedId = mistakeIdSchema.safeParse(mistakeId);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Invalid mistake ID." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data with audio and metadata." },
      { status: 400 },
    );
  }

  const audioEntry = formData.get("audio");
  if (!(audioEntry instanceof File) || audioEntry.size <= 0) {
    return NextResponse.json({ error: "Missing audio recording." }, { status: 400 });
  }
  if (audioEntry.size > MAX_RECORDING_BYTES) {
    return NextResponse.json({ error: "Audio exceeds 25 MB upload limit." }, { status: 413 });
  }

  const normalizedMime = normalizeAudioMimeType(audioEntry.type || "audio/webm");
  if (!ALLOWED_UPLOAD_MIME_TYPES.has(normalizedMime)) {
    return NextResponse.json(
      { error: `Unsupported audio format: ${audioEntry.type || "unknown"}.` },
      { status: 415 },
    );
  }

  let metadataJson: unknown = {};
  const metaRaw = formData.get("metadata");
  if (typeof metaRaw === "string" && metaRaw.trim()) {
    try {
      metadataJson = JSON.parse(metaRaw);
    } catch {
      return NextResponse.json({ error: "Invalid JSON metadata." }, { status: 400 });
    }
  }

  const parsedMeta = evaluateDrillMetadataSchema.safeParse(metadataJson);
  if (!parsedMeta.success) {
    return NextResponse.json(
      { error: parsedMeta.error.issues[0]?.message ?? "Invalid drill metadata." },
      { status: 400 },
    );
  }

  const meta = parsedMeta.data;

  // Verify ownership of the mistake and load user speech settings
  const [{ data: mistake }, { data: profile }] = await Promise.all([
    supabase
      .from("mistakes")
      .select(
        "id, type, key, title, status, consecutive_drill_passes, clean_sessions_since_practice, mastered_at",
      )
      .eq("id", parsedId.data)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("long_pause_ms, filler_words")
      .eq("id", user.id)
      .maybeSingle(),
  ]);

  if (!mistake) {
    return NextResponse.json({ error: "Mistake not found." }, { status: 404 });
  }

  const attemptId = crypto.randomUUID();
  const ext = getAudioFileExtension(normalizedMime);
  const audioPath = `${user.id}/drills/${mistake.id}/${attemptId}.${ext}`;
  const audioBuffer = Buffer.from(await audioEntry.arrayBuffer());

  // 1. Upload drill audio privately
  const { error: uploadErr } = await supabase.storage
    .from("recordings")
    .upload(audioPath, audioBuffer, {
      contentType: normalizedMime,
      upsert: true,
    });

  if (uploadErr) {
    return NextResponse.json(
      { error: `Failed to store drill audio: ${uploadErr.message}` },
      { status: 500 },
    );
  }

  const mode = meta.provider ?? getDefaultAiProviderMode();
  const longPauseMs = profile?.long_pause_ms ?? LONG_PAUSE_DEFAULT_MS;
  const userFillerWords =
    profile?.filler_words && profile.filler_words.length > 0
      ? profile.filler_words
      : [...DEFAULT_FILLER_WORDS];

  try {
    // 2. Verbatim STT
    const stt = await transcribeWithFallback(audioBuffer, normalizedMime, mode);
    const transcript = stt.text.trim();

    // 3. Objective pause & filler signals
    const pauseStats = calculatePauseMetrics(
      meta.pauses,
      Math.max(0.5, meta.durationSeconds),
      longPauseMs,
    );
    const wordCount = Math.max(1, countSpokenWords(transcript));
    const fillerStats = calculateFillerMetrics({
      transcript,
      durationSec: Math.max(0.5, meta.durationSeconds),
      wordCount,
      userFillerWords,
    });

    let targetFillerWord: string | null = null;
    let fillerWordCount = fillerStats.fillers;

    if (mistake.type === "filler" && mistake.key.startsWith("filler:")) {
      const slug = mistake.key.slice("filler:".length).replace(/_/g, " ").trim();
      if (slug && slug !== "frequent fillers") {
        targetFillerWord = slug;
        const escaped = slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const re = new RegExp(`\\b${escaped}\\b`, "gi");
        fillerWordCount = (transcript.match(re) ?? []).length;
      }
    }

    // 4. AI evaluation
    const evaluation = await evaluateDrillAttemptWithFallback(
      {
        mistakeType: mistake.type as MistakeType,
        mistakeKey: mistake.key,
        mistakeTitle: mistake.title,
        itemKind: meta.itemKind,
        instruction: meta.instruction || "Speak clearly applying the target rule.",
        itemPrompt: meta.itemPrompt,
        targetAnswer: meta.targetAnswer,
        transcript,
        durationSeconds: meta.durationSeconds,
        longPauseCount: pauseStats.longPauses,
        longPauseThresholdMs: longPauseMs,
        fillerWordCount,
        targetFillerWord,
      },
      mode,
    );

    const nowIso = new Date().toISOString();

    // 5. Persist drill_attempts row
    const { data: insertedAttempt, error: attemptErr } = await supabase
      .from("drill_attempts")
      .insert({
        id: attemptId,
        mistake_id: mistake.id,
        user_id: user.id,
        item_kind: meta.itemKind,
        item_prompt: meta.itemPrompt,
        target_answer: meta.targetAnswer,
        audio_path: audioPath,
        transcript,
        passed: evaluation.passed,
        score: evaluation.score,
        feedback: evaluation.feedback,
      })
      .select("*")
      .single();

    if (attemptErr || !insertedAttempt) {
      throw new Error(attemptErr?.message ?? "Could not save drill attempt.");
    }

    // 6. Apply mastery transition (open -> practicing -> mastered)
    const mastery = applyDrillAttemptToMastery(
      {
        status: mistake.status as MistakeStatus,
        consecutive_drill_passes: mistake.consecutive_drill_passes,
        clean_sessions_since_practice: mistake.clean_sessions_since_practice,
        mastered_at: mistake.mastered_at,
      },
      evaluation.passed,
      nowIso,
    );

    await supabase
      .from("mistakes")
      .update({
        status: mastery.nextStatus,
        consecutive_drill_passes: mastery.consecutiveDrillPasses,
        clean_sessions_since_practice: mastery.cleanSessionsSincePractice,
        last_practiced_at: nowIso,
        mastered_at: mastery.masteredAt,
      })
      .eq("id", mistake.id)
      .eq("user_id", user.id);

    // 7. Award +30 mastery points if newly mastered
    let gamification: GamificationRewardSummary | null = null;
    if (mastery.newlyMastered) {
      gamification = await awardMistakeMasteredPoints(user.id, mistake.id, mistake.title);
    }

    const { data: signed } = await supabase.storage
      .from("recordings")
      .createSignedUrl(audioPath, 3600);

    revalidatePath("/", "layout");
    revalidatePath("/fix-mistakes");
    revalidatePath(`/fix-mistakes/${mistake.id}`);
    revalidatePath("/today");

    return NextResponse.json({
      attempt: {
        id: insertedAttempt.id,
        mistake_id: insertedAttempt.mistake_id,
        user_id: insertedAttempt.user_id,
        item_kind: insertedAttempt.item_kind,
        item_prompt: insertedAttempt.item_prompt,
        target_answer: insertedAttempt.target_answer,
        audio_path: insertedAttempt.audio_path,
        transcript: insertedAttempt.transcript,
        passed: insertedAttempt.passed,
        score: insertedAttempt.score,
        feedback: insertedAttempt.feedback,
        created_at: insertedAttempt.created_at,
        signed_audio_url: signed?.signedUrl ?? null,
      },
      improvedSentence: evaluation.improvedSentence,
      providers: {
        stt: stt.provider,
        evaluator: evaluation.provider,
      },
      mastery: {
        status: mastery.nextStatus,
        consecutiveDrillPasses: mastery.consecutiveDrillPasses,
        cleanSessionsSincePractice: mastery.cleanSessionsSincePractice,
        masteredAt: mastery.masteredAt,
        newlyMastered: mastery.newlyMastered,
      },
      gamification,
    });
  } catch (err) {
    // Clean up orphaned audio on error
    await supabase.storage.from("recordings").remove([audioPath]).catch(() => undefined);

    if (err instanceof AiConfigError) {
      return NextResponse.json({ error: err.message, code: "AI_CONFIG_MISSING" }, { status: 503 });
    }
    if (err instanceof AiQuotaError) {
      return NextResponse.json(
        {
          error: `${err.provider.toUpperCase()} quota or rate limit reached. Switch providers (Gemini ↔ Groq) and retry.`,
          code: "AI_QUOTA_EXCEEDED",
          provider: err.provider,
        },
        { status: 429 },
      );
    }

    const message = err instanceof Error ? err.message : "Drill evaluation failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
