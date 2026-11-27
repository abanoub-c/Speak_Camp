import { NextResponse } from "next/server";
import { findPromptAudioSpec } from "@/features/level-test/content/forms";
import { promptAudioQuerySchema } from "@/features/level-test/schemas";
import { synthesizeSpeechWithFallback } from "@/lib/ai/providers/tts";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 30;

/**
 * GET /api/level-test/prompt-audio?formId=form-a&key=lr_0
 *
 * Serves spoken TTS audio for Listen & Repeat (Part 2), Quick-Fire (Part 3),
 * and Listen & Summarize (Part 5). Synthesizes once via Deepgram Aura-2 / Gemini TTS
 * and caches the audio in the private `ai-audio` bucket under `level-test-prompts/`
 * so all future test takers get instant, zero-cost playback.
 */
export async function GET(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const parsed = promptAudioQuerySchema.safeParse({
    formId: searchParams.get("formId") ?? "",
    key: searchParams.get("key") ?? "",
  });

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid prompt audio request." }, { status: 400 });
  }

  const { formId, key } = parsed.data;
  const spec = findPromptAudioSpec(formId, key);
  if (!spec) {
    return NextResponse.json({ error: "Prompt audio not found." }, { status: 404 });
  }

  const cachePath = `level-test-prompts/${formId}/${key}.mp3`;
  const wavCachePath = `level-test-prompts/${formId}/${key}.wav`;

  let admin: ReturnType<typeof createAdminClient> | null = null;
  try {
    admin = createAdminClient();
  } catch {
    admin = null;
  }

  // 1. Check cached audio in Supabase Storage first
  if (admin) {
    const { data: mp3Blob } = await admin.storage.from("ai-audio").download(cachePath);
    if (mp3Blob) {
      const buf = Buffer.from(await mp3Blob.arrayBuffer());
      return new NextResponse(buf, {
        status: 200,
        headers: {
          "Content-Type": "audio/mpeg",
          "Cache-Control": "private, max-age=86400",
        },
      });
    }

    const { data: wavBlob } = await admin.storage.from("ai-audio").download(wavCachePath);
    if (wavBlob) {
      const buf = Buffer.from(await wavBlob.arrayBuffer());
      return new NextResponse(buf, {
        status: 200,
        headers: {
          "Content-Type": "audio/wav",
          "Cache-Control": "private, max-age=86400",
        },
      });
    }
  }

  // 2. Synthesize on demand and store in cache for all future runs
  try {
    const voice = spec.partKey === "listen_summarize" ? "Puck" : "Kore";
    const tts = await synthesizeSpeechWithFallback({
      text: spec.script,
      voice,
      accent: "US",
      speed: 1.0,
      isPreview: spec.partKey !== "listen_summarize",
    });

    if (admin) {
      const targetPath = tts.fileExtension === "mp3" ? cachePath : wavCachePath;
      await admin.storage.from("ai-audio").upload(targetPath, tts.buffer, {
        contentType: tts.mimeType,
        upsert: true,
      });
    }

    return new NextResponse(new Uint8Array(tts.buffer), {
      status: 200,
      headers: {
        "Content-Type": tts.mimeType,
        "Cache-Control": "private, max-age=86400",
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not synthesize prompt audio. Browser speech fallback available.",
      },
      { status: 503 },
    );
  }
}
