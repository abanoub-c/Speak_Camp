import { NextResponse } from "next/server";
import {
  ALLOWED_UPLOAD_MIME_TYPES,
  MAX_RECORDING_BYTES,
} from "@/features/evaluation/schemas";
import { levelTestItemUploadMetaSchema, uuidSchema } from "@/features/level-test/schemas";
import { getAudioFileExtension, normalizeAudioMimeType } from "@/lib/audio/recorder";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";

interface RouteContext {
  params: Promise<{ testId: string; itemId: string }>;
}

/**
 * POST /api/level-test/[testId]/items/[itemId]/upload
 * Uploads a single Level Test item recording into the private `recordings` bucket
 * under `<userId>/level-tests/<testId>/<itemId>.<ext>` and stores VAD pauses + duration.
 */
export async function POST(request: Request, context: RouteContext) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }

  const { testId, itemId } = await context.params;
  if (!uuidSchema.safeParse(testId).success || !uuidSchema.safeParse(itemId).success) {
    return NextResponse.json({ error: "Invalid test or item ID." }, { status: 400 });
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
    return NextResponse.json({ error: "Expected multipart/form-data payload." }, { status: 400 });
  }

  const audioEntry = formData.get("audio");
  if (!(audioEntry instanceof File) || audioEntry.size <= 0) {
    return NextResponse.json({ error: "Missing or empty audio file." }, { status: 400 });
  }
  if (audioEntry.size > MAX_RECORDING_BYTES) {
    return NextResponse.json({ error: "Audio exceeds 25 MB limit." }, { status: 413 });
  }

  const normalizedMime = normalizeAudioMimeType(audioEntry.type || "audio/webm");
  if (!ALLOWED_UPLOAD_MIME_TYPES.has(normalizedMime)) {
    return NextResponse.json({ error: `Unsupported audio format: ${audioEntry.type}` }, { status: 415 });
  }

  let metadataJson: unknown = {};
  const metaRaw = formData.get("metadata");
  if (typeof metaRaw === "string" && metaRaw.trim()) {
    try {
      metadataJson = JSON.parse(metaRaw);
    } catch {
      return NextResponse.json({ error: "Invalid metadata JSON." }, { status: 400 });
    }
  }

  const parsedMeta = levelTestItemUploadMetaSchema.safeParse(metadataJson);
  if (!parsedMeta.success) {
    return NextResponse.json(
      { error: parsedMeta.error.issues[0]?.message ?? "Invalid upload metadata." },
      { status: 400 },
    );
  }

  // Verify item ownership
  const { data: item } = await supabase
    .from("level_test_items")
    .select("id, test_id, part_order")
    .eq("id", itemId)
    .eq("test_id", testId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!item) {
    return NextResponse.json({ error: "Level test item not found." }, { status: 404 });
  }

  const ext = getAudioFileExtension(normalizedMime);
  const audioPath = `${user.id}/level-tests/${testId}/${itemId}.${ext}`;
  const audioBytes = Buffer.from(await audioEntry.arrayBuffer());

  const { error: storageError } = await supabase.storage
    .from("recordings")
    .upload(audioPath, audioBytes, {
      contentType: normalizedMime,
      upsert: true,
    });

  if (storageError) {
    return NextResponse.json(
      { error: `Could not store recording: ${storageError.message}` },
      { status: 500 },
    );
  }

  const { error: updateError } = await supabase
    .from("level_test_items")
    .update({
      audio_path: audioPath,
      duration_seconds: parsedMeta.data.durationSeconds,
      mime_type: normalizedMime,
      pauses: parsedMeta.data.pauses as unknown as Json,
      status: "uploaded",
      error_message: null,
    })
    .eq("id", itemId)
    .eq("user_id", user.id);

  if (updateError) {
    return NextResponse.json(
      { error: `Could not update test item: ${updateError.message}` },
      { status: 500 },
    );
  }

  // Advance test progress cursor for seamless resume
  await supabase
    .from("level_tests")
    .update({ current_part_index: item.part_order })
    .eq("id", testId)
    .eq("user_id", user.id);

  return NextResponse.json({
    ok: true,
    itemId,
    audioPath,
    status: "uploaded",
  });
}
