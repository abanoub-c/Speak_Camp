import { z } from "zod";

export type PronunciationAccent = "US" | "UK" | "AU";

export interface ParsedDictionaryEntry {
  word: string;
  ipa: string | null;
  audioByAccent: Partial<Record<PronunciationAccent | "default", string>>;
  partOfSpeech: string | null;
  definition: string | null;
}

export interface PronunciationGuidePayload {
  word: string;
  ipa: string | null;
  respelling: string | null;
  partOfSpeech: string | null;
  definition: string | null;
  audioUrl: string;
  fallbackAudioUrl: string;
  audioSource: "native" | "tts";
  accent: PronunciationAccent;
  youglishUrl: string;
  mouthTip: string | null;
}

/**
 * Cleans and validates a target word or short phrase for pronunciation lookup / TTS.
 */
export function normalizePronunciationWord(raw: string): string {
  return raw
    .replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9']+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

/**
 * Extracts a clean lookup word from a pronunciation mistake title/key/occurrences
 * (e.g. `pronunciation:comfortable`, `/θ/ in "think"`, or `Pronunciation: "through"`).
 */
export function extractTargetWordFromMistake(input: {
  key: string;
  title: string;
  occurrences?: ReadonlyArray<{ original?: string | null; correction?: string | null }>;
}): string | null {
  // 1. Quoted word in title, e.g. `/θ/ in "think"` or `Pronunciation: 'usually'`
  const quotedMatch = /["'“”‘’]([a-zA-Z][a-zA-Z'-]{1,30})["'“”‘’]/.exec(input.title);
  if (quotedMatch?.[1]) {
    return normalizePronunciationWord(quotedMatch[1]);
  }

  // 2. First single-word occurrence original/correction
  for (const occ of input.occurrences ?? []) {
    const candidate = normalizePronunciationWord(occ.correction || occ.original || "");
    if (candidate && !candidate.includes(" ") && candidate.length >= 2) {
      return candidate;
    }
  }

  // 3. Normalized mistake key suffix (`pronunciation:comfortable` -> `comfortable`)
  const keyParts = input.key.split(":");
  const suffix = keyParts[keyParts.length - 1]?.replace(/[_-]+/g, " ").trim() ?? "";
  if (suffix && /^[a-zA-Z\s'-]{2,40}$/.test(suffix) && !/^(sound|phoneme|general|clarity)$/i.test(suffix)) {
    return normalizePronunciationWord(suffix);
  }

  // 4. Plain single-word title fallback
  const cleanTitle = normalizePronunciationWord(input.title.replace(/^pronunciation[:\s-]*/i, ""));
  if (cleanTitle && cleanTitle.split(" ").length <= 3) {
    return cleanTitle;
  }

  return null;
}

const dictPhoneticSchema = z.object({
  text: z.string().optional(),
  audio: z.string().optional(),
});

const dictMeaningSchema = z.object({
  partOfSpeech: z.string().optional(),
  definitions: z
    .array(
      z.object({
        definition: z.string().optional(),
      }),
    )
    .optional(),
});

const dictEntrySchema = z.object({
  word: z.string().optional(),
  phonetic: z.string().optional(),
  phonetics: z.array(dictPhoneticSchema).optional(),
  meanings: z.array(dictMeaningSchema).optional(),
});

const dictResponseSchema = z.array(dictEntrySchema);

function classifyAudioAccent(url: string): PronunciationAccent | "default" {
  const lower = url.toLowerCase();
  if (/[-_]us(\.|[-_])/.test(lower)) return "US";
  if (/[-_]uk(\.|[-_])|[-_]gb(\.|[-_])/.test(lower)) return "UK";
  if (/[-_]au(\.|[-_])/.test(lower)) return "AU";
  return "default";
}

function isSafeHttpsAudioUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

/**
 * Parses a Free Dictionary API (`api.dictionaryapi.dev`) JSON payload into
 * structured IPA, US/UK/AU native audio URLs, and a concise definition.
 */
export function parseFreeDictionaryResponse(
  rawJson: unknown,
  preferredAccent: PronunciationAccent = "US",
): ParsedDictionaryEntry | null {
  const parsed = dictResponseSchema.safeParse(rawJson);
  if (!parsed.success || parsed.data.length === 0) {
    return null;
  }

  const first = parsed.data[0]!;
  const audioByAccent: Partial<Record<PronunciationAccent | "default", string>> = {};
  let preferredIpa: string | null = null;
  let fallbackIpa: string | null = first.phonetic?.trim() || null;

  for (const entry of parsed.data) {
    if (!fallbackIpa && entry.phonetic?.trim()) {
      fallbackIpa = entry.phonetic.trim();
    }
    for (const ph of entry.phonetics ?? []) {
      const audio = ph.audio?.trim() ?? "";
      const text = ph.text?.trim() ?? "";
      if (text && !fallbackIpa) {
        fallbackIpa = text;
      }
      if (audio && isSafeHttpsAudioUrl(audio)) {
        const bucket = classifyAudioAccent(audio);
        if (!audioByAccent[bucket]) {
          audioByAccent[bucket] = audio;
        }
        if (!audioByAccent.default) {
          audioByAccent.default = audio;
        }
        if (bucket === preferredAccent && text && !preferredIpa) {
          preferredIpa = text;
        }
      }
    }
  }

  const firstMeaning = first.meanings?.find(
    (m) => m.definitions && m.definitions.some((d) => Boolean(d.definition?.trim())),
  );
  const shortDef =
    firstMeaning?.definitions?.find((d) => Boolean(d.definition?.trim()))?.definition?.trim() ??
    null;

  return {
    word: first.word?.trim() || "",
    ipa: preferredIpa ?? fallbackIpa,
    audioByAccent,
    partOfSpeech: firstMeaning?.partOfSpeech?.trim() || null,
    definition: shortDef && shortDef.length > 140 ? `${shortDef.slice(0, 137)}…` : shortDef,
  };
}

/**
 * Selects the best native human audio URL matching the user's chosen accent.
 */
export function pickNativeAudioUrl(
  entry: ParsedDictionaryEntry | null,
  accent: PronunciationAccent,
): string | null {
  if (!entry) return null;
  return (
    entry.audioByAccent[accent] ??
    entry.audioByAccent.US ??
    entry.audioByAccent.UK ??
    entry.audioByAccent.default ??
    null
  );
}

// Ordered multi-character IPA sequences first so digraphs/diphthongs map cleanly.
const IPA_REPLACEMENTS: ReadonlyArray<readonly [string, string]> = [
  ["tʃ", "ch"],
  ["t͡ʃ", "ch"],
  ["dʒ", "j"],
  ["d͡ʒ", "j"],
  ["aɪə", "eye-uh"],
  ["aʊə", "ow-uh"],
  ["eɪ", "ay"],
  ["aɪ", "eye"],
  ["ɔɪ", "oy"],
  ["oʊ", "oh"],
  ["əʊ", "oh"],
  ["aʊ", "ow"],
  ["ɪə", "eer"],
  ["eə", "air"],
  ["ʊə", "oor"],
  ["iː", "ee"],
  ["uː", "oo"],
  ["ɑː", "ah"],
  ["ɔː", "aw"],
  ["ɜːr", "ur"],
  ["ɜː", "ur"],
  ["ɝ", "ur"],
  ["ɚ", "er"],
  ["ər", "er"],
  ["əl", "uhl"],
  ["ən", "uhn"],
  ["ŋ", "ng"],
  ["θ", "th"],
  ["ð", "dh"],
  ["ʃ", "sh"],
  ["ʒ", "zh"],
  ["ɹ", "r"],
  ["ɾ", "d"],
  ["ʔ", ""],
  ["j", "y"],
  ["i", "ee"],
  ["ɪ", "ih"],
  ["e", "eh"],
  ["ɛ", "eh"],
  ["æ", "a"],
  ["ʌ", "uh"],
  ["ə", "uh"],
  ["ɑ", "ah"],
  ["ɒ", "o"],
  ["ɔ", "aw"],
  ["ʊ", "oo"],
  ["u", "oo"],
  ["ː", ""],
  ["̩", ""],
  ["̃", ""],
  ["ʰ", ""],
];

function transliterateIpaSyllable(rawSyllable: string): string {
  let out = "";
  let i = 0;
  while (i < rawSyllable.length) {
    let matched = false;
    for (const [pattern, replacement] of IPA_REPLACEMENTS) {
      if (rawSyllable.startsWith(pattern, i)) {
        out += replacement;
        i += pattern.length;
        matched = true;
        break;
      }
    }
    if (!matched) {
      const ch = rawSyllable[i]!;
      if (/[a-zA-Z'-]/.test(ch)) {
        out += ch;
      }
      i += 1;
    }
  }
  return out;
}

/**
 * Converts an IPA string (e.g. `/ˈkʌm.fə.tə.bəl/` or `/ˈθʌr.oʊ/`) into a friendly,
 * syllable-stressed learner respelling (`KUM-fuh-tuh-buhl`, `THUHR-oh`).
 * Stressed syllables marked by `ˈ` are capitalized so learners immediately see word stress.
 */
export function ipaToFriendlyRespelling(ipa: string | null | undefined): string | null {
  if (!ipa) return null;
  const stripped = ipa.replace(/^[/[\s]+|[/\]\s]+$/g, "").trim();
  if (!stripped) return null;

  // Split words first if phrase, then split syllables on `.`, `ˈ`, `ˌ`.
  const words = stripped.split(/\s+/).filter(Boolean);
  const convertedWords = words.map((wordIpa) => {
    // Insert delimiter before primary/secondary stress markers while keeping the marker attached.
    const rawParts = wordIpa
      .replace(/([ˈˌ])/g, ".$1")
      .split(".")
      .map((s) => s.trim())
      .filter(Boolean);

    const renderedParts = rawParts
      .map((part) => {
        const isPrimaryStressed = part.startsWith("ˈ");
        const cleanPart = part.replace(/^[ˈˌ]+/, "");
        const spoken = transliterateIpaSyllable(cleanPart);
        if (!spoken) return "";
        return isPrimaryStressed && rawParts.length > 1 ? spoken.toUpperCase() : spoken.toLowerCase();
      })
      .filter(Boolean);

    return renderedParts.join("-");
  });

  const result = convertedWords.filter(Boolean).join(" ").trim();
  return result || null;
}

const ARTICULATION_TIPS: ReadonlyArray<{ test: RegExp; tip: string }> = [
  {
    test: /\/θ\/|\/th\/|θ/i,
    tip: "Place the tip of your tongue lightly between your upper and lower front teeth and push air out softly without vibrating your throat.",
  },
  {
    test: /\/ð\/|ð/i,
    tip: "Rest your tongue tip gently between your front teeth (like /θ/), but turn your voice on so your throat vibrates.",
  },
  {
    test: /\/r\/|\/ɹ\/|weak sound \/r\//i,
    tip: "Bunch or curl your tongue slightly back without letting the tip touch the roof of your mouth, and round your lips lightly.",
  },
  {
    test: /\/v\/|weak sound \/v\//i,
    tip: "Touch your upper front teeth gently against your lower lip and turn your voice on (unlike /f/, your throat should vibrate).",
  },
  {
    test: /\/l\/|weak sound \/l\//i,
    tip: "Press the tip of your tongue firmly against the ridge right behind your upper front teeth and let air flow around the sides.",
  },
  {
    test: /\/ʃ\/|\/sh\/|ʃ/i,
    tip: "Round your lips slightly, pull your tongue back from your teeth, and blow a steady stream of air.",
  },
  {
    test: /\/tʃ\/|\/ch\/|tʃ/i,
    tip: "Start with your tongue touching the roof ridge like /t/, then release briskly into a rounded /sh/ sound.",
  },
  {
    test: /\/dʒ\/|dʒ/i,
    tip: "Touch the ridge behind your upper teeth like /d/ and release with voice into a smooth /zh/ sound.",
  },
  {
    test: /\/ŋ\/|\/ng\/|ŋ/i,
    tip: "Raise the back of your tongue to the soft palate and let the voiced sound resonate through your nose—avoid adding a hard /g/ at the end.",
  },
  {
    test: /\/æ\/|æ/i,
    tip: "Open your mouth wide, drop your jaw, and keep your tongue low and forward (as in 'cat').",
  },
  {
    test: /\/ɪ\/|\/iː\/|ɪ/i,
    tip: "Contrast short relaxed /ɪ/ ('sit') with long tense /iː/ ('seat' — smile slightly and hold the vowel longer).",
  },
  {
    test: /\/ɜː\/|\/ɝ\/|ɜː|ɝ/i,
    tip: "Keep your tongue mid-high and slightly pulled back with gently rounded lips—avoid flattening the vowel before 'r'.",
  },
];

/**
 * Generates an actionable mouth/tongue placement tip from the AI issue note and/or IPA.
 */
export function buildArticulationTip(
  issue?: string | null,
  ipa?: string | null,
): string | null {
  // Prioritize matching the specific sound flagged by Azure/Gemini in `issue` first.
  if (issue) {
    for (const rule of ARTICULATION_TIPS) {
      if (rule.test.test(issue)) {
        return rule.tip;
      }
    }
  }

  // Otherwise check the word's IPA for high-value English learner sounds (/θ/, /ð/, /ɜː/, /æ/, etc.).
  if (ipa) {
    for (const rule of ARTICULATION_TIPS) {
      if (rule.test.test(ipa)) {
        return rule.tip;
      }
    }
  }

  return "Listen once at 1.0×, then play at 0.7× slow speed and shadow the stressed syllable aloud 3 times.";
}

/**
 * Builds a clean YouGlish URL so learners can hear real native speakers say the word
 * inside authentic YouTube sentences.
 */
export function buildYouGlishUrl(
  word: string,
  accent: PronunciationAccent = "US",
): string {
  const clean = normalizePronunciationWord(word);
  const slug = encodeURIComponent(clean.toLowerCase());
  const region = accent === "UK" ? "uk" : accent === "AU" ? "aus" : "us";
  return `https://youglish.com/pronounce/${slug}/english/${region}`;
}
