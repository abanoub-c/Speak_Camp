import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { ALLOWED_UPLOAD_MIME_TYPES, MAX_RECORDING_BYTES } from "@/features/evaluation/schemas";
import { scheduleNextReview } from "@/features/lessons/lib/srs";
import { lessonAttemptMetadataSchema, lessonIdSchema } from "@/features/lessons/schemas";
import {
  lessonKindToEvalType,
  runSpokenAttemptPipeline,
} from "@/features/lessons/server/spoken-attempt";
import { AiConfigError, AiQuotaError } from "@/lib/ai/models";
import { getAudioFileExtension, normalizeAudioMimeType } from "@/lib/audio/recorder";
import { getLocalToday } from "@/lib/date/tz";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { DrillItemKind, LessonKind } from "@/types/domain";

export const maxDuration = 60;

interface RouteContext {
  params: Promise<{ lessonId: string }>;
}

/**
 * POST /api/lessons/[lessonId]/attempt
 * Evaluates a spoken attempt inside any step of the Daily Lesson runner (`try`, `practice`, `review`, `use`):
 * 1. Uploads audio privately to `recordings` bucket (`{userId}/lessons/{lessonId}/{attemptId}.{ext}`).
 * 2. Runs shared verbatim STT + pause/filler + AI evaluator pipeline.
 * 3. Persists `lesson_attempts` row and marks lesson `in_progress` if still `ready`.
 * 4. On `review` step, advances/steps back the linked `lesson_reviews` spaced-repetition schedule.
 */
export async function POST(request: Request, context: RouteContext) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }

  const { lessonId } = await context.params;
  const parsedId = lessonIdSchema.safeParse(lessonId);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Invalid lesson ID." }, { status: 400 });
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

  const parsedMeta = lessonAttemptMetadataSchema.safeParse(metadataJson);
  if (!parsedMeta.success) {
    return NextResponse.json(
      { error: parsedMeta.error.issues[0]?.message ?? "Invalid attempt metadata." },
      { status: 400 },
    );
  }

  const meta = parsedMeta.data;

  const [{ data: lesson }, { data: profile }] = await Promise.all([
    supabase
      .from("lessons")
      .select("id, target_key, title, kind, status, started_at")
      .eq("id", parsedId.data)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("timezone, long_pause_ms, filler_words")
      .eq("id", user.id)
      .maybeSingle(),
  ]);

  if (!lesson) {
    return NextResponse.json({ error: "Lesson not found." }, { status: 404 });
  }

  // If this is an interleaved review item, evaluate against that review's target rather than today's lesson
  let evalTargetKey = lesson.target_key;
  let evalTargetTitle = lesson.title;
  let evalKind = lesson.kind as LessonKind;
  let linkedReview: { id: string; step: number; lapses: number; status: string } | null = null;

  if (meta.step === "review" && meta.reviewId) {
    const { data: rev } = await supabase
      .from("lesson_reviews")
      .select("id, target_key, title, kind, step, lapses, status")
      .eq("id", meta.reviewId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (rev) {
      evalTargetKey = rev.target_key;
      evalTargetTitle = rev.title;
      evalKind = rev.kind as LessonKind;
      linkedReview = { id: rev.id, step: rev.step, lapses: rev.lapses, status: rev.status };
    }
  }

  const attemptId = crypto.randomUUID();
  const ext = getAudioFileExtension(normalizedMime);
  const audioPath = `${user.id}/lessons/${lesson.id}/${attemptId}.${ext}`;
  const audioBuffer = Buffer.from(await audioEntry.arrayBuffer());

  const itemKind: DrillItemKind =
    meta.step === "use"
      ? "mini_talk"
      : meta.step === "try"
        ? "transform"
        : meta.targetAnswer && meta.targetAnswer !== meta.itemPrompt
          ? "transform"
          : "say_sentence";

  try {
    const result = await runSpokenAttemptPipeline({
      supabase,
      audioPath,
      audioBuffer,
      mimeType: normalizedMime,
      durationSeconds: meta.durationSeconds,
      pauses: meta.pauses,
      longPauseMs: profile?.long_pause_ms,
      userFillerWords: profile?.filler_words,
      targetType: lessonKindToEvalType(evalKind, evalTargetKey),
      targetKey: evalTargetKey,
      targetTitle: evalTargetTitle,
      itemKind,
      instruction: meta.instruction,
      itemPrompt: meta.itemPrompt,
      targetAnswer: meta.targetAnswer,
      providerMode: meta.aiProvider,
    });

    const nowIso = new Date().toISOString();

    const { data: insertedAttempt, error: insertErr } = await supabase
      .from("lesson_attempts")
      .insert({
        id: attemptId,
        lesson_id: lesson.id,
        user_id: user.id,
        review_id: linkedReview?.id ?? null,
        step: meta.step,
        item_id: meta.itemId,
        item_prompt: meta.itemPrompt,
        audio_path: audioPath,
        transcript: result.transcript,
        passed: result.evaluation.passed,
        score: result.evaluation.score,
        feedback: result.evaluation.feedback,
        improved_sentence: result.evaluation.improvedSentence,
      })
      .select("*")
      .single();

    if (insertErr || !insertedAttempt) {
      throw new Error(insertErr?.message ?? "Could not save lesson attempt.");
    }

    // Move lesson from ready -> in_progress on first spoken attempt
    if (lesson.status === "ready") {
      await supabase
        .from("lessons")
        .update({ status: "in_progress", started_at: lesson.started_at ?? nowIso })
        .eq("id", lesson.id)
        .eq("user_id", user.id);
    }

    // Advance spaced-repetition schedule for interleaved review checks
    let reviewSchedule: { nextDueDate: string; intervalDays: number; nextStep: number } | null = null;
    if (linkedReview) {
      const localToday = getLocalToday(profile?.timezone || "UTC");
      const sched = scheduleNextReview(linkedReview.step, result.evaluation.passed, localToday);
      await supabase
        .from("lesson_reviews")
        .update({
          step: sched.nextStep,
          due_date: sched.nextDueDate,
          last_reviewed_at: nowIso,
          lapses: linkedReview.lapses + sched.lapsesDelta,
          status:
            linkedReview.status === "relapsed" && result.evaluation.passed
              ? "learning"
              : linkedReview.status,
        })
        .eq("id", linkedReview.id)
        .eq("user_id", user.id);

      reviewSchedule = {
        nextDueDate: sched.nextDueDate,
        intervalDays: sched.intervalDays,
        nextStep: sched.nextStep,
      };
    }

    revalidatePath("/learn");
    revalidatePath(`/learn/lesson/${lesson.id}`);

    return NextResponse.json({
      attempt: {
        ...insertedAttempt,
        signed_audio_url: result.signedAudioUrl,
      },
      improvedSentence: result.evaluation.improvedSentence,
      providers: {
        stt: result.sttProvider,
        evaluator: result.evaluation.provider,
      },
      reviewSchedule,
    });
  } catch (err) {
    if (err instanceof AiConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    if (err instanceof AiQuotaError) {
      return NextResponse.json({ error: err.message }, { status: 429 });
    }
    const message = err instanceof Error ? err.message : "Could not evaluate spoken attempt.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
