import { NextResponse } from "next/server";
import { consumeShopAiCredit } from "@/features/gamification/engine";
import { getUserEquippedAndCredits } from "@/features/gamification/queries";
import {
  AI_SPEED_OPTIONS,
  AI_TTS_DAILY_FREE_QUOTA,
  SHADOWING_ACCENT_META,
} from "@/features/shadowing/constants";
import { buildAiClipWordTimings } from "@/features/shadowing/lib/word-timings";
import { mapAiClipRow } from "@/features/shadowing/queries";
import { generateTtsSchema } from "@/features/shadowing/schemas";
import { getGeminiClient, normalizeGeminiError } from "@/lib/ai/gemini";
import { AiConfigError, AiQuotaError, GEMINI_MODELS } from "@/lib/ai/models";
import { ensureWavAudio } from "@/lib/audio/wav";
import { getLocalToday } from "@/lib/date/tz";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";

export const maxDuration = 60;

/**
 * POST /api/ai/tts
 * Synthesizes a 1-minute shadowing clip using Gemini TTS (`gemini-2.5-flash-preview-tts`),
 * wraps PCM into WAV, stores privately in `ai-audio`, enforces `ai_usage` daily quota (3/day),
 * and returns the persisted `AiClipRecord` with a 1-hour signed audio URL.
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

  const { topic, cefrLevel, accent, voice, speed, script } = parsed.data;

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

  const accentHint = SHADOWING_ACCENT_META[accent].styleHint;
  const speedOption =
    AI_SPEED_OPTIONS.find((opt) => Math.abs(opt.value - speed) < 0.08) ?? AI_SPEED_OPTIONS[1]!;

  const ttsPrompt = [
    `Read the following English shadowing script aloud naturally in a ${accentHint} accent, ${speedOption.promptHint}.`,
    `Read ONLY the exact script text below with clear articulation and natural phrasing. Do not add any intro or commentary:`,
    "",
    script,
  ].join("\n");

  let audioBuffer: Buffer;
  let audioDurationSec: number;

  try {
    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: GEMINI_MODELS.tts,
      contents: ttsPrompt,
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
    const audioPart = parts.find(
      (part) => Boolean(part.inlineData?.data),
    );

    if (!audioPart?.inlineData?.data) {
      return NextResponse.json(
        { error: "Gemini TTS did not return audio bytes. Please try again or pick another voice." },
        { status: 502 },
      );
    }

    const rawBytes = Buffer.from(audioPart.inlineData.data, "base64");
    const normalizedWav = ensureWavAudio(rawBytes, audioPart.inlineData.mimeType);
    audioBuffer = normalizedWav.buffer;
    audioDurationSec = normalizedWav.durationSeconds;
  } catch (err) {
    const normalized = normalizeGeminiError(err);
    if (normalized instanceof AiConfigError) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is required for AI 1-minute voice synthesis." },
        { status: 503 },
      );
    }
    if (normalized instanceof AiQuotaError) {
      return NextResponse.json(
        { error: "Gemini TTS rate limit or quota reached. Please wait a moment and try again." },
        { status: 429 },
      );
    }
    return NextResponse.json(
      { error: normalized.message || "AI voice synthesis failed." },
      { status: 500 },
    );
  }

  if (requiresShopCredit) {
    const creditRes = await consumeShopAiCredit(user.id, "ai-voice-credits-5");
    if (!creditRes.consumed) {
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

  const clipId = crypto.randomUUID();
  const audioPath = `${user.id}/${clipId}.wav`;

  const { error: uploadErr } = await supabase.storage
    .from("ai-audio")
    .upload(audioPath, audioBuffer, {
      contentType: "audio/wav",
      upsert: true,
    });

  if (uploadErr) {
    return NextResponse.json(
      { error: `Could not store AI audio clip: ${uploadErr.message}` },
      { status: 500 },
    );
  }

  const wordTimings = buildAiClipWordTimings(script, audioDurationSec);

  const { data: insertedClip, error: insertErr } = await supabase
    .from("ai_clips")
    .insert({
      id: clipId,
      user_id: user.id,
      topic,
      cefr_level: cefrLevel,
      accent,
      voice,
      speed,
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
