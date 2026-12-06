import type { PatternImpact, PronunciationSoundCategory } from "@/types/domain";

export interface ClassifiedPronunciationPattern {
  key: string;
  title: string;
  sound: PronunciationSoundCategory;
  defaultExplanation: string;
}

const SOUND_PATTERN_META: Record<PronunciationSoundCategory, ClassifiedPronunciationPattern> = {
  word_stress: {
    key: "pronunciation:word_stress",
    title: "Primary word stress",
    sound: "word_stress",
    defaultExplanation:
      "English listeners rely on stressed syllables to recognize words quickly. Make the stressed syllable slightly louder, longer, and clearer while keeping unstressed syllables relaxed.",
  },
  v_b: {
    key: "pronunciation:sound_v_b",
    title: "/v/ vs /b/ contrast",
    sound: "v_b",
    defaultExplanation:
      "For /v/, touch your top teeth gently against your lower lip and let air vibrate through (very, video, never). Pressing both lips together turns it into /b/.",
  },
  r_l: {
    key: "pronunciation:sound_r_l",
    title: "/r/ vs /l/ contrast",
    sound: "r_l",
    defaultExplanation:
      "For /l/, tap your tongue tip on the ridge behind your top teeth. For /r/, pull the tongue slightly back without touching the roof of your mouth.",
  },
  p_b: {
    key: "pronunciation:sound_p_b",
    title: "/p/ vs /b/ aspiration",
    sound: "p_b",
    defaultExplanation:
      "English /p/ at the start of stressed syllables has a crisp puff of air (paper, people, park). Without that breath release, listeners often hear /b/.",
  },
  short_long_vowel: {
    key: "pronunciation:short_long_vowel",
    title: "Short vs. long vowels",
    sound: "short_long_vowel",
    defaultExplanation:
      "English vowel pairs like live/leave, ship/sheep, and full/fool differ in both tongue tension and length. Keep short vowels relaxed and crisp, and stretch tense vowels smoothly.",
  },
  consonant_cluster: {
    key: "pronunciation:consonant_cluster",
    title: "Consonant clusters",
    sound: "consonant_cluster",
    defaultExplanation:
      "When two or three consonants sit together (street, asked, world), glide cleanly from one sound to the next without inserting an extra vowel or dropping a key consonant.",
  },
  final_consonant: {
    key: "pronunciation:final_consonant",
    title: "Final consonant endings",
    sound: "final_consonant",
    defaultExplanation:
      "Dropping final -s, -t, -d, or -ed endings can blur plural nouns and past-tense verbs. Finish the last consonant lightly so listeners catch the grammatical ending.",
  },
  th: {
    key: "pronunciation:sound_th",
    title: "/θ/ & /ð/ ('th') sounds",
    sound: "th",
    defaultExplanation:
      "Place the tip of your tongue lightly against the edge of your front teeth and let air flow smoothly (think, this, weather) instead of replacing it with /s/, /z/, /t/, or /d/.",
  },
  other: {
    key: "pronunciation:word_clarity",
    title: "Clear word articulation",
    sound: "other",
    defaultExplanation:
      "Slow down slightly on multi-syllable or key content words so every consonant and vowel lands clearly for your listener.",
  },
};

/**
 * Classifies a mispronounced word + issue hint into a reusable sound/stress pattern
 * instead of spawning one card per word.
 */
export function classifyPronunciationIssue(
  word: string,
  issue?: string | null,
  explicitSound?: PronunciationSoundCategory | null,
): ClassifiedPronunciationPattern {
  if (explicitSound && SOUND_PATTERN_META[explicitSound]) {
    return SOUND_PATTERN_META[explicitSound];
  }

  const probe = `${issue ?? ""} ${word}`.toLowerCase();
  const issueOnly = (issue ?? "").toLowerCase();

  // 1. Word stress
  if (/\bstress|syllable\s+stress|wrong\s+syllable|accented\s+syllable/i.test(issueOnly)) {
    return SOUND_PATTERN_META.word_stress;
  }

  // 2. /th/ sound (theta / eth)
  if (/\/θ\/|\/ð\/|\/th\/|\/dh\/|\bth\b|theta|interdental/i.test(issueOnly)) {
    return SOUND_PATTERN_META.th;
  }

  // 3. /v/ vs /b/ or /f/
  if (/\/v\/|\/b\/.*\/v\/|sounded\s+like\s+\/?[bf]\/?|\bv\b\s*(vs|and|to|->|sounded)/i.test(issueOnly)) {
    return SOUND_PATTERN_META.v_b;
  }

  // 4. /p/ vs /b/
  if (/\/p\/|aspirat|sounded\s+like\s+\/?b\/?|\bp\b\s*(vs|and|to|->|sounded)/i.test(issueOnly)) {
    return SOUND_PATTERN_META.p_b;
  }

  // 5. /r/ vs /l/
  if (/\/r\/|\/l\/|\br\b\s*(vs|and|to|->)\s*\bl\b|\bl\b\s*(vs|and|to|->)\s*\br\b/i.test(issueOnly)) {
    return SOUND_PATTERN_META.r_l;
  }

  // 6. Final consonants / -ed / -s endings
  if (/\bfinal\b|ending|dropped\s+.*(t|d|s|ed)|word-final|silent\s+end/i.test(issueOnly)) {
    return SOUND_PATTERN_META.final_consonant;
  }

  // 7. Consonant clusters
  if (/cluster|blend|consonant\s+group|epenthe/i.test(issueOnly)) {
    return SOUND_PATTERN_META.consonant_cluster;
  }

  // 8. Short vs long vowels
  if (
    /vowel|\/iː\/|\/ɪ\/|\/iy\/|\/ih\/|\/æ\/|\/ae\/|\/ɛ\/|\/eh\/|\/uː\/|\/ʊ\/|\/uw\/|\/uh\/|\/ɑː\/|\/ʌ\/|diphthong|schwa/i.test(
      issueOnly,
    )
  ) {
    return SOUND_PATTERN_META.short_long_vowel;
  }

  // 9. Fallback heuristic on the word itself if the hint explicitly mentioned a sound without slashes
  if (/^th|th$/i.test(word.trim()) && /sound|pronoun|artic/i.test(probe)) {
    return SOUND_PATTERN_META.th;
  }

  return SOUND_PATTERN_META.other;
}

/**
 * Maps an Azure Speech phoneme symbol (ARPAbet / IPA) + word context to our canonical sound category.
 */
export function mapAzurePhonemeToSound(
  phonemeSymbol: string,
  word: string,
): PronunciationSoundCategory {
  const sym = phonemeSymbol.trim().toLowerCase().replace(/^\/+|\/+$/g, "");
  if (!sym) return "other";

  if (sym === "th" || sym === "dh" || sym === "θ" || sym === "ð") return "th";
  if (sym === "v") return "v_b";
  if (sym === "p") return "p_b";
  if (sym === "r" || sym === "l" || sym === "ɹ") return "r_l";

  if (
    /^(iy|ih|ey|eh|ae|aa|ao|ow|uh|uw|ah|ax|er|ay|aw|oy|iː|ɪ|eɪ|ɛ|æ|ɑː|ɔː|oʊ|ʊ|uː|ʌ|ə|ɜː)$/.test(
      sym,
    )
  ) {
    return "short_long_vowel";
  }

  const cleanWord = word.trim().toLowerCase();
  if (
    (sym === "t" || sym === "d" || sym === "s" || sym === "z" || sym === "k") &&
    (cleanWord.endsWith(sym) || cleanWord.endsWith("ed") || cleanWord.endsWith("es"))
  ) {
    return "final_consonant";
  }

  return "other";
}

/**
 * Research-backed intelligibility & communication impact weights (1 = low, 2 = medium, 3 = high).
 * Based on Munro & Derwing (2006) Functional Load, Levis (2018) Intelligibility Principle,
 * and Ferris (1999, 2011) treatable vs. untreatable error priorities.
 */
const HIGH_IMPACT_KEYS = new Set<string>([
  // High functional load pronunciation & prosody
  "pronunciation:word_stress",
  "pronunciation:sound_v_b",
  "pronunciation:sound_r_l",
  "pronunciation:sound_p_b",
  "pronunciation:short_long_vowel",
  // Meaning-critical grammar & fluency breakdowns
  "grammar:verb_tense",
  "grammar:word_order",
  "pause:long_hesitations",
  "structure:run_on_sentences",
]);

const LOW_IMPACT_KEYS = new Set<string>([
  // Low functional load / accent-level features (still intelligible in context)
  "pronunciation:sound_th",
  "pronunciation:final_consonant",
  "pronunciation:word_clarity",
]);

export function getPatternImpact(key: string): PatternImpact {
  const normalized = key.trim().toLowerCase();
  if (HIGH_IMPACT_KEYS.has(normalized)) return 3;
  if (LOW_IMPACT_KEYS.has(normalized)) return 1;
  // Legacy per-word pronunciation cards default to low until grouped into a sound pattern
  if (normalized.startsWith("pronunciation:") && !normalized.startsWith("pronunciation:sound_")) {
    return 1;
  }
  return 2;
}

export function getImpactLabel(impact: PatternImpact): "High impact" | "Medium impact" | "Low impact" {
  if (impact === 3) return "High impact";
  if (impact === 1) return "Low impact";
  return "Medium impact";
}

export function getPronunciationSoundMeta(
  sound: PronunciationSoundCategory,
): ClassifiedPronunciationPattern {
  return SOUND_PATTERN_META[sound] ?? SOUND_PATTERN_META.other;
}
