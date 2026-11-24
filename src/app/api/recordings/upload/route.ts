import { NextResponse } from "next/server";
import {
  ALLOWED_UPLOAD_MIME_TYPES,
  MAX_RECORDING_BYTES,
  uploadMetadataSchema,
} from "@/features/evaluation/schemas";
import { getAudioFileExtension, normalizeAudioMimeType } from "@/lib/audio/recorder";
import { getLocalToday } from "@/lib/date/tz";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured on this server." },
      { status: 503 },
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data payload with audio and metadata." },
      { status: 400 },
    );
  }

  const audioEntry = formData.get("audio");
  if (!(audioEntry instanceof File)) {
    return NextResponse.json({ error: "Missing audio file." }, { status: 400 });
  }

  if (audioEntry.size <= 0) {
    return NextResponse.json({ error: "Audio file is empty." }, { status: 400 });
  }

  if (audioEntry.size > MAX_RECORDING_BYTES) {
    return NextResponse.json(
      { error: "Audio recording exceeds the 25 MB upload limit." },
      { status: 413 },
    );
  }

  const normalizedMime = normalizeAudioMimeType(audioEntry.type || "audio/webm");
  if (!ALLOWED_UPLOAD_MIME_TYPES.has(normalizedMime)) {
    return NextResponse.json(
      { error: `Unsupported audio format: ${audioEntry.type || "unknown"}.` },
      { status: 415 },
    );
  }

  const metadataRaw = formData.get("metadata");
  let metadataJson: unknown = {};
  if (typeof metadataRaw === "string" && metadataRaw.trim()) {
    try {
      metadataJson = JSON.parse(metadataRaw);
    } catch {
      return NextResponse.json({ error: "Invalid JSON in metadata field." }, { status: 400 });
    }
  }

  const parsedMeta = uploadMetadataSchema.safeParse(metadataJson);
  if (!parsedMeta.success) {
    return NextResponse.json(
      { error: parsedMeta.error.issues[0]?.message ?? "Invalid recording metadata." },
      { status: 400 },
    );
  }

  const meta = parsedMeta.data;

  // Fetch user timezone for local_date calculation.
  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("id", user.id)
    .maybeSingle();
  const timezone = profile?.timezone || "UTC";
  const localDate = getLocalToday(timezone);

  // Resolve or create the parent practice_sessions row.
  let sessionId = meta.sessionId ?? null;
  let existingSessionExerciseType: string = meta.exerciseType;
  let existingSessionPatternLen = meta.pattern?.length ?? 1;

  if (sessionId) {
    const { data: existingSession, error: sessionLookupError } = await supabase
      .from("practice_sessions")
      .select("id, exercise_type, pattern")
      .eq("id", sessionId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (sessionLookupError || !existingSession) {
      return NextResponse.json({ error: "Practice session not found." }, { status: 404 });
    }
    existingSessionExerciseType = existingSession.exercise_type;
    existingSessionPatternLen = Array.isArray(existingSession.pattern)
      ? Math.max(1, existingSession.pattern.length)
      : 1;
  } else {
    const { data: createdSession, error: createSessionError } = await supabase
      .from("practice_sessions")
      .insert({
        user_id: user.id,
        camp_id: meta.campId ?? null,
        category_id: meta.categoryId ?? null,
        video_id: meta.videoId ?? null,
        ai_clip_id: meta.aiClipId ?? null,
        retest_of_session_id: meta.retestOfSessionId ?? null,
        pattern: meta.pattern ?? null,
        exercise_type: meta.exerciseType,
        topic: meta.topic,
        duration_seconds: Math.max(1, Math.round(meta.durationSeconds)),
        local_date: localDate,
        status: "uploading",
      })
      .select("id")
      .single();

    if (createSessionError || !createdSession) {
      return NextResponse.json(
        { error: createSessionError?.message ?? "Could not create practice session." },
        { status: 500 },
      );
    }
    sessionId = createdSession.id;
  }

  const recordingId = crypto.randomUUID();
  const ext = getAudioFileExtension(normalizedMime);
  const audioPath = `${user.id}/${sessionId}/${recordingId}.${ext}`;
  const audioBuffer = Buffer.from(await audioEntry.arrayBuffer());

  // Upload to private `recordings` bucket (owner-scoped RLS policy).
  const { error: uploadError } = await supabase.storage
    .from("recordings")
    .upload(audioPath, audioBuffer, {
      contentType: normalizedMime,
      upsert: true,
    });

  if (uploadError) {
    return NextResponse.json(
      { error: `Storage upload failed: ${uploadError.message}` },
      { status: 500 },
    );
  }

  const storedDuration =
    meta.trimmedDurationSeconds && meta.trimmedDurationSeconds > 0
      ? meta.trimmedDurationSeconds
      : meta.durationSeconds;

  const { error: insertRecError } = await supabase.from("recordings").insert({
    id: recordingId,
    session_id: sessionId,
    user_id: user.id,
    round_index: meta.roundIndex,
    target_seconds: meta.targetSeconds ?? null,
    audio_path: audioPath,
    duration_seconds: Math.round(storedDuration * 100) / 100,
    mime_type: normalizedMime,
    pauses: meta.pauses as unknown as Json,
    status: "uploaded",
  });

  if (insertRecError) {
    // Clean up orphaned file if DB insert failed.
    await supabase.storage.from("recordings").remove([audioPath]).catch(() => undefined);
    return NextResponse.json(
      { error: `Failed to save recording metadata: ${insertRecError.message}` },
      { status: 500 },
    );
  }

  const isIntermediateRepeatTalkRound =
    existingSessionExerciseType === "repeat_talk" &&
    existingSessionPatternLen > 1 &&
    meta.roundIndex < existingSessionPatternLen - 1;

  if (!isIntermediateRepeatTalkRound) {
    await supabase
      .from("practice_sessions")
      .update({ status: "processing" })
      .eq("id", sessionId);
  }

  return NextResponse.json(
    {
      sessionId,
      recordingId,
      audioPath,
      status: "uploaded",
    },
    { status: 201 },
  );
}
