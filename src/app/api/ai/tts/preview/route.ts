import { NextResponse } from "next/server";
import { AI_VOICE_CATALOG } from "@/features/shadowing/constants";
import { voicePreviewQuerySchema } from "@/features/shadowing/schemas";
import { AiConfigError, AiQuotaError, getConfiguredAiProviders } from "@/lib/ai/models";
import { synthesizeSpeechWithFallback } from "@/lib/ai/providers/tts";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 30;

const PREVIEW_CACHE_VERSION = "v2";

function buildPreviewStoragePath(
  engine: "deepgram" | "gemini",
  voice: string,
  accent: string,
  ext: "mp3" | "wav",
): string {
  return `_voice_previews/${PREVIEW_CACHE_VERSION}/${engine}_${voice}_${accent}.${ext}`;
}

/**
 * GET /api/ai/tts/preview?voice=Kore&accent=US
 * Returns a short (~3s) audio sample of the selected voice (Deepgram Aura-2 MP3 primary,
 * Gemini TTS WAV fallback) without consuming daily AI clip quota.
 * Previews are cached in Supabase Storage (`ai-audio/_voice_previews/v2/...`).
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
  const parsed = voicePreviewQuerySchema.safeParse({
    voice: searchParams.get("voice") ?? undefined,
    accent: searchParams.get("accent") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid voice preview parameters." },
      { status: 400 },
    );
  }

  const { voice, accent } = parsed.data;
  const voiceOption = AI_VOICE_CATALOG.find((item) => item.id === voice);
  if (!voiceOption) {
    return NextResponse.json({ error: "Unknown voice." }, { status: 400 });
  }

  const configured = getConfiguredAiProviders();
  const preferredEngine: "deepgram" | "gemini" =
    accent === "IN" && configured.gemini
      ? "gemini"
      : configured.deepgram
        ? "deepgram"
        : "gemini";
  const preferredExt: "mp3" | "wav" = preferredEngine === "deepgram" ? "mp3" : "wav";
  const preferredMime = preferredEngine === "deepgram" ? "audio/mpeg" : "audio/wav";
  const preferredCachePath = buildPreviewStoragePath(preferredEngine, voice, accent, preferredExt);

  // 1. Serve from shared private storage cache if already synthesized.
  let adminClient: ReturnType<typeof createAdminClient> | null = null;
  try {
    adminClient = createAdminClient();
    const { data: cachedBlob } = await adminClient.storage
      .from("ai-audio")
      .download(preferredCachePath);
    if (cachedBlob && cachedBlob.size > 100) {
      const cachedBytes = await cachedBlob.arrayBuffer();
      return new NextResponse(cachedBytes, {
        status: 200,
        headers: {
          "Content-Type": preferredMime,
          "Cache-Control": "private, max-age=86400, immutable",
          "X-Voice-Preview-Cache": "HIT",
        },
      });
    }
  } catch {
    adminClient = null;
  }

  // 2. Synthesize live (~0.5s on Deepgram Aura-2 MP3, fallback to Gemini TTS WAV).
  let audioBuffer: Buffer;
  let mimeType: "audio/mpeg" | "audio/wav";
  let cachePath: string;

  try {
    const synthesized = await synthesizeSpeechWithFallback({
      text: voiceOption.previewText,
      voice,
      accent,
      isPreview: true,
    });
    audioBuffer = synthesized.buffer;
    mimeType = synthesized.mimeType;
    cachePath = buildPreviewStoragePath(
      synthesized.engine,
      voice,
      accent,
      synthesized.fileExtension,
    );
  } catch (err) {
    if (err instanceof AiConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    if (err instanceof AiQuotaError) {
      return NextResponse.json(
        { error: "Voice preview is temporarily rate-limited. Wait a few seconds and try again." },
        { status: 429 },
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not generate voice preview." },
      { status: 500 },
    );
  }

  // 3. Persist to shared storage cache (best-effort).
  if (adminClient) {
    await adminClient.storage
      .from("ai-audio")
      .upload(cachePath, audioBuffer, {
        contentType: mimeType,
        upsert: true,
      })
      .catch(() => undefined);
  }

  return new NextResponse(new Uint8Array(audioBuffer), {
    status: 200,
    headers: {
      "Content-Type": mimeType,
      "Cache-Control": "private, max-age=86400, immutable",
      "X-Voice-Preview-Cache": "MISS",
    },
  });
}
