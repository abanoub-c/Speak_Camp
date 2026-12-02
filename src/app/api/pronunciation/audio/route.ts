import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { AiConfigError, AiQuotaError, getConfiguredAiProviders } from "@/lib/ai/models";
import { normalizePronunciationWord } from "@/lib/ai/pronunciation-guide";
import { synthesizeSpeechWithFallback } from "@/lib/ai/providers/tts";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 25;

const CACHE_VERSION = "v1";

const querySchema = z.object({
  word: z.string().trim().min(1).max(80),
  accent: z.enum(["US", "UK", "AU"]).default("US"),
});

function buildWordCachePath(
  engine: "deepgram" | "gemini",
  accent: string,
  cleanWord: string,
  ext: "mp3" | "wav",
): string {
  const slug = cleanWord
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);
  const hash = createHash("sha256").update(cleanWord.toLowerCase()).digest("hex").slice(0, 10);
  return `_word_audio/${CACHE_VERSION}/${engine}_${accent}_${slug || "word"}_${hash}.${ext}`;
}

/**
 * GET /api/pronunciation/audio?word=comfortable&accent=US
 * Synthesizes a crisp pronunciation clip for a single word or short phrase using
 * Deepgram Aura-2 MP3 (primary) or Gemini TTS WAV (fallback), cached forever in
 * Supabase Storage (`ai-audio/_word_audio/v1/...`) so each word is generated once.
 * Never consumes the learner's daily AI 1-minute shadowing clip quota.
 */
export async function GET(request: Request) {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }
  }

  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({
    word: searchParams.get("word") ?? "",
    accent: searchParams.get("accent") ?? "US",
  });

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid word audio request." }, { status: 400 });
  }

  const cleanWord = normalizePronunciationWord(parsed.data.word);
  if (!cleanWord) {
    return NextResponse.json({ error: "Provide a valid word." }, { status: 400 });
  }

  const { accent } = parsed.data;
  const configured = getConfiguredAiProviders();
  const preferredEngine: "deepgram" | "gemini" = configured.deepgram ? "deepgram" : "gemini";
  const wavCachePath = buildWordCachePath(preferredEngine, accent, cleanWord, "wav");
  const legacyMp3CachePath = buildWordCachePath(preferredEngine, accent, cleanWord, "mp3");

  // 1. Check shared Supabase Storage cache first (instant replay, zero API cost).
  let adminClient: ReturnType<typeof createAdminClient> | null = null;
  if (isSupabaseConfigured()) {
    try {
      adminClient = createAdminClient();
      const { data: cachedWav } = await adminClient.storage
        .from("ai-audio")
        .download(wavCachePath);
      if (cachedWav && cachedWav.size > 100) {
        const bytes = await cachedWav.arrayBuffer();
        return new NextResponse(bytes, {
          status: 200,
          headers: {
            "Content-Type": "audio/wav",
            "Cache-Control": "private, max-age=604800, immutable",
            "X-Word-Audio-Cache": "HIT",
          },
        });
      }
      if (preferredEngine === "deepgram") {
        const { data: cachedMp3 } = await adminClient.storage
          .from("ai-audio")
          .download(legacyMp3CachePath);
        if (cachedMp3 && cachedMp3.size > 100) {
          const bytes = await cachedMp3.arrayBuffer();
          return new NextResponse(bytes, {
            status: 200,
            headers: {
              "Content-Type": "audio/mpeg",
              "Cache-Control": "private, max-age=604800, immutable",
              "X-Word-Audio-Cache": "HIT",
            },
          });
        }
      }
    } catch {
      adminClient = null;
    }
  }

  // 2. Synthesize via Deepgram Aura-2 MP3 (primary) or Gemini TTS WAV (fallback).
  let audioBuffer: Buffer;
  let mimeType: "audio/mpeg" | "audio/wav";
  let cachePath: string;

  try {
    const synthesized = await synthesizeSpeechWithFallback({
      text: cleanWord,
      voice: "Kore",
      accent,
      isPreview: true,
    });
    audioBuffer = synthesized.buffer;
    mimeType = synthesized.mimeType;
    cachePath = buildWordCachePath(
      synthesized.engine,
      accent,
      cleanWord,
      synthesized.fileExtension,
    );
  } catch (err) {
    if (err instanceof AiConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    if (err instanceof AiQuotaError) {
      return NextResponse.json(
        { error: "Word audio is temporarily rate-limited. Please try again in a moment." },
        { status: 429 },
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not synthesize word audio." },
      { status: 500 },
    );
  }

  // 3. Persist to shared cache (best-effort; never blocks playback).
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
      "Cache-Control": "private, max-age=604800, immutable",
      "X-Word-Audio-Cache": "MISS",
    },
  });
}
