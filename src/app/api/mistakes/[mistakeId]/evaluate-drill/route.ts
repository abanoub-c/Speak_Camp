import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { ALLOWED_UPLOAD_MIME_TYPES, MAX_RECORDING_BYTES } from "@/features/evaluation/schemas";
import { runSpokenAttemptPipeline } from "@/features/lessons/server/spoken-attempt";
import { evaluateDrillMetadataSchema, mistakeIdSchema } from "@/features/mistakes/schemas";
import { AiConfigError, AiQuotaError } from "@/lib/ai/models";
import { getAudioFileExtension, normalizeAudioMimeType } from "@/lib/audio/recorder";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { MistakeStatus, MistakeType } from "@/types/domain";

export const maxDuration = 60;

interface RouteContext {
  params: Promise<{ mistakeId: string }>;
}

/**
 * POST /api/mistakes/[mistakeId]/evaluate-drill
 * Extra-practice spoken drill evaluator powered by the shared `runSpokenAttemptPipeline`.
 * Note (Phase 12): Mastery now graduates strictly via clean free-speech use across 3 different days
 * (`lesson_reviews`), so extra-practice drills record `drill_attempts` + `last_practiced_at` without
 * altering legacy mastery status.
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

  try {
    const pipeline = await runSpokenAttemptPipeline({
      supabase,
      audioPath,
      audioBuffer,
      mimeType: normalizedMime,
      durationSeconds: meta.durationSeconds,
      pauses: meta.pauses,
      longPauseMs: profile?.long_pause_ms,
      userFillerWords: profile?.filler_words,
      targetType: mistake.type as MistakeType,
      targetKey: mistake.key,
      targetTitle: mistake.title,
      itemKind: meta.itemKind,
      instruction: meta.instruction || "Speak clearly applying the target rule.",
      itemPrompt: meta.itemPrompt,
      targetAnswer: meta.targetAnswer,
      providerMode: meta.provider,
    });

    const nowIso = new Date().toISOString();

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
        transcript: pipeline.transcript,
        passed: pipeline.evaluation.passed,
        score: pipeline.evaluation.score,
        feedback: pipeline.evaluation.feedback,
      })
      .select("*")
      .single();

    if (attemptErr || !insertedAttempt) {
      throw new Error(attemptErr?.message ?? "Could not save drill attempt.");
    }

    await supabase
      .from("mistakes")
      .update({ last_practiced_at: nowIso })
      .eq("id", mistake.id)
      .eq("user_id", user.id);

    revalidatePath("/learn");
    revalidatePath("/learn/patterns");
    revalidatePath(`/learn/patterns/${mistake.id}`);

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
        signed_audio_url: pipeline.signedAudioUrl,
      },
      improvedSentence: pipeline.evaluation.improvedSentence,
      providers: {
        stt: pipeline.sttProvider,
        evaluator: pipeline.evaluation.provider,
      },
      mastery: {
        status: mistake.status as MistakeStatus,
        consecutiveDrillPasses: mistake.consecutive_drill_passes,
        cleanSessionsSincePractice: mistake.clean_sessions_since_practice,
        masteredAt: mistake.mastered_at,
        newlyMastered: false,
      },
      gamification: null,
    });
  } catch (err) {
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
