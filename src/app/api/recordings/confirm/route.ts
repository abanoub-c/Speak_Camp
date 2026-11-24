import { NextResponse } from "next/server";
import { z } from "zod";
import { ALLOWED_UPLOAD_MIME_TYPES, uploadMetadataSchema } from "@/features/evaluation/schemas";
import { normalizeAudioMimeType } from "@/lib/audio/recorder";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";

const confirmSchema = z.object({
  sessionId: z.string().uuid(),
  recordingId: z.string().uuid(),
  audioPath: z.string().min(5).max(400),
  mimeType: z.string().min(1).default("audio/webm"),
  metadata: uploadMetadataSchema,
});

/**
 * POST /api/recordings/confirm
 * Step 2 of direct-to-Supabase Storage uploads: registers the uploaded audio blob
 * into `recordings` and advances `practice_sessions.status`.
 */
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

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = confirmSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid recording confirmation payload." },
      { status: 400 },
    );
  }

  const { sessionId, recordingId, audioPath, mimeType, metadata: meta } = parsed.data;
  const expectedPrefix = `${user.id}/${sessionId}/`;
  if (!audioPath.startsWith(expectedPrefix)) {
    return NextResponse.json({ error: "Invalid storage path ownership." }, { status: 403 });
  }

  const normalizedMime = normalizeAudioMimeType(mimeType);
  if (!ALLOWED_UPLOAD_MIME_TYPES.has(normalizedMime)) {
    return NextResponse.json({ error: `Unsupported audio format: ${mimeType}` }, { status: 415 });
  }

  const { data: sessionRow, error: sessionErr } = await supabase
    .from("practice_sessions")
    .select("id, exercise_type, pattern")
    .eq("id", sessionId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (sessionErr || !sessionRow) {
    return NextResponse.json({ error: "Practice session not found." }, { status: 404 });
  }

  const storedDuration =
    meta.trimmedDurationSeconds && meta.trimmedDurationSeconds > 0
      ? meta.trimmedDurationSeconds
      : meta.durationSeconds;

  const { error: insertErr } = await supabase.from("recordings").insert({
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

  if (insertErr) {
    return NextResponse.json(
      { error: `Failed to register recording: ${insertErr.message}` },
      { status: 500 },
    );
  }

  const patternLen = Array.isArray(sessionRow.pattern) ? Math.max(1, sessionRow.pattern.length) : 1;
  const isIntermediateRepeatTalkRound =
    sessionRow.exercise_type === "repeat_talk" && patternLen > 1 && meta.roundIndex < patternLen - 1;

  if (!isIntermediateRepeatTalkRound) {
    await supabase
      .from("practice_sessions")
      .update({ status: "processing" })
      .eq("id", sessionId)
      .eq("user_id", user.id);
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
