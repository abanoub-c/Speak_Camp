import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ALLOWED_UPLOAD_MIME_TYPES,
  MAX_RECORDING_BYTES,
  uploadMetadataSchema,
} from "@/features/evaluation/schemas";
import { getAudioFileExtension, normalizeAudioMimeType } from "@/lib/audio/recorder";
import { getLocalToday } from "@/lib/date/tz";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

const requestSchema = z.object({
  mimeType: z.string().min(1).default("audio/webm"),
  sizeBytes: z.number().int().positive().max(MAX_RECORDING_BYTES),
  metadata: uploadMetadataSchema,
});

/**
 * POST /api/recordings/upload-url
 * Step 1 of direct-to-Supabase Storage uploads so recordings up to 25 MB bypass
 * Vercel Hobby's 4.5 MB serverless function payload ceiling.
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

  const parsed = requestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid upload request." },
      { status: 400 },
    );
  }

  const normalizedMime = normalizeAudioMimeType(parsed.data.mimeType);
  if (!ALLOWED_UPLOAD_MIME_TYPES.has(normalizedMime)) {
    return NextResponse.json(
      { error: `Unsupported audio format: ${parsed.data.mimeType}` },
      { status: 415 },
    );
  }

  const meta = parsed.data.metadata;
  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("id", user.id)
    .maybeSingle();
  const localDate = getLocalToday(profile?.timezone || "UTC");

  let sessionId = meta.sessionId ?? null;
  if (sessionId) {
    const { data: existingSession, error: lookupErr } = await supabase
      .from("practice_sessions")
      .select("id")
      .eq("id", sessionId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (lookupErr || !existingSession) {
      return NextResponse.json({ error: "Practice session not found." }, { status: 404 });
    }
  } else {
    const { data: createdSession, error: createErr } = await supabase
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

    if (createErr || !createdSession) {
      return NextResponse.json(
        { error: createErr?.message ?? "Could not create practice session." },
        { status: 500 },
      );
    }
    sessionId = createdSession.id;
  }

  const recordingId = crypto.randomUUID();
  const ext = getAudioFileExtension(normalizedMime);
  const audioPath = `${user.id}/${sessionId}/${recordingId}.${ext}`;

  const { data: signed, error: signErr } = await supabase.storage
    .from("recordings")
    .createSignedUploadUrl(audioPath, { upsert: true });

  if (signErr || !signed?.signedUrl) {
    return NextResponse.json(
      { error: signErr?.message ?? "Could not generate signed upload URL." },
      { status: 500 },
    );
  }

  return NextResponse.json(
    {
      sessionId,
      recordingId,
      audioPath,
      signedUrl: signed.signedUrl,
      token: signed.token,
      mimeType: normalizedMime,
    },
    { status: 200 },
  );
}
