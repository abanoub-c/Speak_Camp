import { NextResponse } from "next/server";
import { AI_VOICE_CATALOG, SHADOWING_ACCENT_META } from "@/features/shadowing/constants";
import { voicePreviewQuerySchema } from "@/features/shadowing/schemas";
import { getGeminiClient, normalizeGeminiError } from "@/lib/ai/gemini";
import { AiConfigError, AiQuotaError, GEMINI_MODELS } from "@/lib/ai/models";
import { ensureWavAudio } from "@/lib/audio/wav";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 30;

const PREVIEW_CACHE_VERSION = "v1";
const PREVIEW_CACHE_HEADERS = {
  "Content-Type": "audio/wav",
  "Cache-Control": "private, max-age=86400, immutable",
} as const;

function buildPreviewStoragePath(voice: string, accent: string): string {
  return `_voice_previews/${PREVIEW_CACHE_VERSION}/${voice}_${accent}.wav`;
}

/**
 * GET /api/ai/tts/preview?voice=Kore&accent=US
 * Returns a short (~3s) WAV sample of the selected Gemini prebuilt voice so learners
 * can audition voices while switching—without consuming their daily AI clip quota.
 * Generated previews are cached in Supabase Storage (`ai-audio/_voice_previews/...`)
 * so subsequent plays are near-instant and do not re-hit Gemini TTS.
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

  const cachePath = buildPreviewStoragePath(voice, accent);

  // 1. Serve from shared private storage cache if this voice+accent sample was already synthesized.
  let adminClient: ReturnType<typeof createAdminClient> | null = null;
  try {
    adminClient = createAdminClient();
    const { data: cachedBlob } = await adminClient.storage.from("ai-audio").download(cachePath);
    if (cachedBlob && cachedBlob.size > 44) {
      const cachedBytes = await cachedBlob.arrayBuffer();
      return new NextResponse(cachedBytes, {
        status: 200,
        headers: {
          ...PREVIEW_CACHE_HEADERS,
          "X-Voice-Preview-Cache": "HIT",
        },
      });
    }
  } catch {
    // Cache miss or service role unavailable in local dev — continue to live synthesis.
    adminClient = null;
  }

  // 2. Synthesize a crisp ~3s voice sample via Gemini TTS (`v1beta`).
  const accentHint = SHADOWING_ACCENT_META[accent].styleHint;
  const previewPrompt = [
    `Read this short English voice preview naturally in a ${accentHint} accent at a clear conversational pace.`,
    `Read ONLY the exact sentence below without adding anything else:`,
    "",
    voiceOption.previewText,
  ].join("\n");

  let wavBuffer: Buffer;
  try {
    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: GEMINI_MODELS.tts,
      contents: previewPrompt,
      config: {
        httpOptions: { apiVersion: "v1beta" },
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: voice,
            },
          },
        },
      },
    });

    const parts = response.candidates?.[0]?.content?.parts ?? [];
    const audioPart = parts.find((part) => Boolean(part.inlineData?.data));
    if (!audioPart?.inlineData?.data) {
      return NextResponse.json(
        { error: "Voice preview could not be generated right now. Please try again." },
        { status: 502 },
      );
    }

    const rawBytes = Buffer.from(audioPart.inlineData.data, "base64");
    const normalized = ensureWavAudio(rawBytes, audioPart.inlineData.mimeType);
    wavBuffer = normalized.buffer;
  } catch (err) {
    const normalized = normalizeGeminiError(err);
    if (normalized instanceof AiConfigError) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is required for voice previews." },
        { status: 503 },
      );
    }
    if (normalized instanceof AiQuotaError) {
      return NextResponse.json(
        { error: "Voice preview is temporarily rate-limited. Wait a few seconds and try again." },
        { status: 429 },
      );
    }
    return NextResponse.json(
      { error: normalized.message || "Could not generate voice preview." },
      { status: 500 },
    );
  }

  // 3. Persist to shared storage cache (best-effort; never blocks returning the audio).
  if (adminClient) {
    await adminClient.storage
      .from("ai-audio")
      .upload(cachePath, wavBuffer, {
        contentType: "audio/wav",
        upsert: true,
      })
      .catch(() => undefined);
  }

  return new NextResponse(new Uint8Array(wavBuffer), {
    status: 200,
    headers: {
      ...PREVIEW_CACHE_HEADERS,
      "X-Voice-Preview-Cache": "MISS",
    },
  });
}
