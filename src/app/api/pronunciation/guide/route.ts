import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildArticulationTip,
  buildYouGlishUrl,
  ipaToFriendlyRespelling,
  normalizePronunciationWord,
  parseFreeDictionaryResponse,
  pickNativeAudioUrl,
  type ParsedDictionaryEntry,
  type PronunciationAccent,
  type PronunciationGuidePayload,
} from "@/lib/ai/pronunciation-guide";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

const querySchema = z.object({
  word: z.string().trim().min(1, "Word is required.").max(80),
  accent: z.enum(["US", "UK", "AU"]).default("US"),
  issue: z.string().trim().max(240).optional(),
});

async function fetchDictionaryEntry(
  lookupWord: string,
  accent: PronunciationAccent,
): Promise<ParsedDictionaryEntry | null> {
  if (!lookupWord || lookupWord.includes(" ")) {
    return null;
  }
  try {
    const res = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(lookupWord.toLowerCase())}`,
      {
        signal: AbortSignal.timeout(4500),
        next: { revalidate: 86400 },
      },
    );
    if (!res.ok) return null;
    const json: unknown = await res.json();
    return parseFreeDictionaryResponse(json, accent);
  } catch {
    return null;
  }
}

function guessBaseLemma(word: string): string | null {
  const lower = word.toLowerCase();
  if (lower.length <= 4 || lower.includes(" ")) return null;
  if (lower.endsWith("ies") && lower.length > 5) return `${lower.slice(0, -3)}y`;
  if (lower.endsWith("ing") && lower.length > 6) return lower.slice(0, -3);
  if (lower.endsWith("ed") && lower.length > 5) return lower.slice(0, -2);
  if (lower.endsWith("es") && lower.length > 5) return lower.slice(0, -2);
  if (lower.endsWith("s") && !lower.endsWith("ss") && lower.length > 4) return lower.slice(0, -1);
  return null;
}

/**
 * GET /api/pronunciation/guide?word=comfortable&accent=US&issue=...
 * Returns real native human audio + IPA from Free Dictionary API when available,
 * paired with a syllable-stressed respelling, mouth-position tip, YouGlish deep link,
 * and a cached Deepgram Aura-2 / Gemini TTS fallback audio URL.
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
    issue: searchParams.get("issue") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid pronunciation lookup." },
      { status: 400 },
    );
  }

  const cleanWord = normalizePronunciationWord(parsed.data.word);
  if (!cleanWord) {
    return NextResponse.json({ error: "Provide a valid English word." }, { status: 400 });
  }

  const { accent, issue } = parsed.data;
  const fallbackAudioUrl = `/api/pronunciation/audio?word=${encodeURIComponent(cleanWord)}&accent=${encodeURIComponent(accent)}`;

  // 1. Try exact word lookup on Free Dictionary API (real human audio + IPA)
  const exactEntry = await fetchDictionaryEntry(cleanWord, accent);
  const nativeAudioUrl = pickNativeAudioUrl(exactEntry, accent);

  // 2. If exact inflected word wasn't in dictionary, try base lemma ONLY for definition context
  //    (keep exact word for TTS audio so e.g. "walked" isn't pronounced as "walk").
  let infoEntry = exactEntry;
  let isLemmaFallback = false;
  if (!infoEntry) {
    const lemma = guessBaseLemma(cleanWord);
    if (lemma) {
      infoEntry = await fetchDictionaryEntry(lemma, accent);
      isLemmaFallback = Boolean(infoEntry);
    }
  }

  const ipa = isLemmaFallback ? null : (exactEntry?.ipa ?? null);
  const respelling = ipaToFriendlyRespelling(ipa);
  const mouthTip = buildArticulationTip(issue, ipa);

  const payload: PronunciationGuidePayload = {
    word: cleanWord,
    ipa,
    respelling,
    partOfSpeech: infoEntry?.partOfSpeech ?? null,
    definition: infoEntry?.definition ?? null,
    audioUrl: nativeAudioUrl ?? fallbackAudioUrl,
    fallbackAudioUrl,
    audioSource: nativeAudioUrl ? "native" : "tts",
    accent,
    youglishUrl: buildYouGlishUrl(cleanWord, accent),
    mouthTip,
  };

  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "Cache-Control": "private, max-age=3600",
    },
  });
}
