import { NextResponse } from "next/server";
import { consumeShopAiCredit } from "@/features/gamification/engine";
import { getUserEquippedAndCredits } from "@/features/gamification/queries";
import { AI_TTS_DAILY_FREE_QUOTA, SHADOWING_CEFR_WORD_BUDGETS } from "@/features/shadowing/constants";
import {
  alignScriptWithSttWords,
  buildAiClipWordTimings,
} from "@/features/shadowing/lib/word-timings";
import { mapAiClipRow } from "@/features/shadowing/queries";
import { generateTtsSchema } from "@/features/shadowing/schemas";
import { AiConfigError, AiQuotaError, getConfiguredAiProviders } from "@/lib/ai/models";
import { DeepgramSttProvider } from "@/lib/ai/providers/stt";
import { synthesizeSpeechWithFallback } from "@/lib/ai/providers/tts";
import { getLocalToday } from "@/lib/date/tz";
import { countSpokenWords } from "@/lib/metrics/tokens";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";

export const maxDuration = 60;

/**
 * POST /api/ai/tts
 * Synthesizes a 1-minute shadowing clip using Deepgram Aura-2 primary (<1s, compact MP3)
 * with automatic Gemini TTS fallback, runs fast Nova-3 word alignment for exact karaoke
 * timestamps when Deepgram is configured, stores privately in `ai-audio`, enforces `ai_usage`
 * daily quota (3/day + Shop credits), and returns the persisted `AiClipRecord`.
 */
export async function POST(request: Request) {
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

  let bodyJson: unknown;
  try {
    bodyJson = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = generateTtsSchema.safeParse(bodyJson);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid TTS request." },
      { status: 400 },
    );
  }

  const { topic, cefrLevel, accent, voice, speed, ttsEngine, script } = parsed.data;
  const targetWpm = parsed.data.targetWpm ?? SHADOWING_CEFR_WORD_BUDGETS[cefrLevel];

  // Fetch user's local_date for accurate daily quota tracking.
  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("id", user.id)
    .maybeSingle();
  const localDate = getLocalToday(profile?.timezone || "UTC");

  // Enforce daily free quota (3/day in `ai_usage`).
  const { data: usageRow, error: usageLookupErr } = await supabase
    .from("ai_usage")
    .select("id, count")
    .eq("user_id", user.id)
    .eq("local_date", localDate)
    .eq("kind", "tts")
    .maybeSingle();

  if (usageLookupErr && /does not exist|schema cache/i.test(usageLookupErr.message)) {
    return NextResponse.json(
      {
        error:
          "Phase 6 database migration (0006_shadowing.sql) has not been applied yet. Run it in Supabase SQL Editor first.",
      },
      { status: 503 },
    );
  }

  const currentCount = usageRow?.count ?? 0;
  const requiresShopCredit = currentCount >= AI_TTS_DAILY_FREE_QUOTA;
  let usedShopCredit = false;
  let remainingShopCredits: number | null = null;

  if (requiresShopCredit) {
    // Verify the user owns extra AI Voice Credits from the Shop before calling Gemini TTS.
    const equipped = await getUserEquippedAndCredits(user.id);
    if (equipped.aiVoiceCredits <= 0) {
      return NextResponse.json(
        {
          error: `You've used all ${AI_TTS_DAILY_FREE_QUOTA} free AI voice generations for today. Grab an AI Voice Credits (+5) pack in the Shop or wait until midnight in your timezone.`,
          code: "QUOTA_EXCEEDED",
          used: currentCount,
          limit: AI_TTS_DAILY_FREE_QUOTA,
          shopCreditsRemaining: 0,
        },
        { status: 429 },
      );
    }
  }

  let audioBuffer: Buffer;
  let audioMimeType: "audio/mpeg" | "audio/wav";
  let fileExtension: "mp3" | "wav";
  let audioDurationSec: number;
  let ttsProvider: string;

  try {
    const synthesized = await synthesizeSpeechWithFallback({
      text: script,
      voice,
      accent,
      speed,
      targetWpm,
      preferredEngine: ttsEngine,
    });
    audioBuffer = synthesized.buffer;
    audioMimeType = synthesized.mimeType;
    fileExtension = synthesized.fileExtension;
    audioDurationSec = synthesized.estimatedDurationSec;
    ttsProvider = synthesized.provider;
  } catch (err) {
    if (err instanceof AiConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    if (err instanceof AiQuotaError) {
      return NextResponse.json(
        { error: "AI TTS rate limit or quota reached. Please wait a moment and try again." },
        { status: 429 },
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "AI voice synthesis failed." },
      { status: 500 },
    );
  }

  // Run fast Deepgram Nova-3 forced alignment (~0.8s) in parallel with Storage upload
  // so karaoke word highlighting & sentence looping are millisecond-exact.
  const clipId = crypto.randomUUID();
  const audioPath = `${user.id}/${clipId}.${fileExtension}`;
  const configured = getConfiguredAiProviders();

  const [uploadResult, alignmentResult] = await Promise.all([
    supabase.storage.from("ai-audio").upload(audioPath, audioBuffer, {
      contentType: audioMimeType,
      upsert: true,
    }),
    configured.deepgram
      ? new DeepgramSttProvider()
          .transcribe(audioBuffer, audioMimeType)
          .then((stt) => alignScriptWithSttWords(script, stt.words, audioDurationSec))
          .catch(() => null)
      : Promise.resolve(null),
  ]);

  if (uploadResult.error) {
    return NextResponse.json(
      { error: `Could not store AI audio clip: ${uploadResult.error.message}` },
      { status: 500 },
    );
  }

  if (requiresShopCredit) {
    const creditRes = await consumeShopAiCredit(user.id, "ai-voice-credits-5");
    if (!creditRes.consumed) {
      await supabase.storage.from("ai-audio").remove([audioPath]).catch(() => undefined);
      return NextResponse.json(
        {
          error: `You've used all ${AI_TTS_DAILY_FREE_QUOTA} free AI voice generations for today. Grab an AI Voice Credits (+5) pack in the Shop or wait until midnight in your timezone.`,
          code: "QUOTA_EXCEEDED",
          used: currentCount,
          limit: AI_TTS_DAILY_FREE_QUOTA,
          shopCreditsRemaining: 0,
        },
        { status: 429 },
      );
    }
    usedShopCredit = true;
    remainingShopCredits = creditRes.remaining;
  }

  const wordTimings = alignmentResult
    ? alignmentResult.timings
    : buildAiClipWordTimings(script, audioDurationSec);
  // Keep exact WAV duration when available; only adopt alignment duration if WAV duration was missing/shorter
  if (alignmentResult && audioDurationSec <= 0) {
    audioDurationSec = alignmentResult.durationSeconds;
  }
  const actualWordCount = countSpokenWords(script);
  const actualWpm =
    audioDurationSec > 0 ? Math.round((actualWordCount / audioDurationSec) * 60) : targetWpm;

  const { data: insertedClip, error: insertErr } = await supabase
    .from("ai_clips")
    .insert({
      id: clipId,
      user_id: user.id,
      topic,
      cefr_level: cefrLevel,
      accent,
      voice,
      speed: 1.0,
      script,
      audio_path: audioPath,
      duration_seconds: audioDurationSec,
      word_timings: wordTimings as unknown as Json,
    })
    .select("*")
    .single();

  if (insertErr || !insertedClip) {
    await supabase.storage.from("ai-audio").remove([audioPath]).catch(() => undefined);
    return NextResponse.json(
      { error: insertErr?.message ?? "Could not save AI clip record." },
      { status: 500 },
    );
  }

  // Increment daily free quota usage only when using a free slot (shop credit already decremented).
  const nextCount = usedShopCredit ? currentCount : currentCount + 1;
  if (!usedShopCredit) {
    if (usageRow) {
      await supabase
        .from("ai_usage")
        .update({ count: nextCount })
        .eq("id", usageRow.id)
        .eq("user_id", user.id);
    } else {
      await supabase.from("ai_usage").insert({
        user_id: user.id,
        local_date: localDate,
        kind: "tts",
        count: 1,
      });
    }
  }

  const { data: signed } = await supabase.storage
    .from("ai-audio")
    .createSignedUrl(audioPath, 3600);

  return NextResponse.json(
    {
      clip: mapAiClipRow(insertedClip, signed?.signedUrl ?? null),
      provider: ttsProvider,
      alignmentExact: Boolean(alignmentResult?.exact),
      actualWpm,
      targetWpm,
      wordCount: actualWordCount,
      quota: {
        used: nextCount,
        limit: AI_TTS_DAILY_FREE_QUOTA,
        usedShopCredit,
        shopCreditsRemaining: remainingShopCredits,
      },
    },
    { status: 201 },
  );
}
