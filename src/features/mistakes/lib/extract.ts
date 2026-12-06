import { classifyPronunciationIssue, getPatternImpact } from "@/features/lessons/lib/impact";
import { calculateFillerMetrics, countSpokenWords } from "@/lib/metrics";
import {
  DEFAULT_FILLER_WORDS,
  type MistakeType,
  type PatternImpact,
  type StoredRecordingAnalysis,
} from "@/types/domain";

export interface ExtractedMistakeCandidate {
  type: MistakeType;
  key: string;
  title: string;
  explanation: string;
  original: string;
  correction: string;
  context: string;
}

export interface GroupedRecordingMistake {
  type: MistakeType;
  key: string;
  title: string;
  explanation: string;
  impact: PatternImpact;
  occurrences: Array<{
    original: string;
    correction: string;
    context: string;
  }>;
}

const GRAMMAR_CANONICAL_MAP: Array<{ pattern: RegExp; slug: string; title: string }> = [
  {
    pattern: /subject[\s_-]*verb|sva|3rd[\s_-]*person|third[\s_-]*person/i,
    slug: "subject_verb_agreement",
    title: "Subject–verb agreement",
  },
  {
    pattern: /past[\s_-]*tense|verb[\s_-]*tense|tense/i,
    slug: "verb_tense",
    title: "Verb tense consistency",
  },
  {
    pattern: /article|a[\s_/-]*an[\s_/-]*the/i,
    slug: "articles",
    title: "Articles (a / an / the)",
  },
  {
    pattern: /preposition/i,
    slug: "prepositions",
    title: "Prepositions",
  },
  {
    pattern: /plural|singular/i,
    slug: "plurals",
    title: "Singular & plural nouns",
  },
  {
    pattern: /word[\s_-]*order|syntax/i,
    slug: "word_order",
    title: "Word order",
  },
  {
    pattern: /pronoun/i,
    slug: "pronouns",
    title: "Pronouns",
  },
  {
    pattern: /verb[\s_-]*form|gerund|infinitive|participle/i,
    slug: "verb_form",
    title: "Verb forms (gerund / infinitive)",
  },
  {
    pattern: /conditional|if[\s_-]*clause/i,
    slug: "conditionals",
    title: "Conditionals",
  },
  {
    pattern: /comparative|superlative/i,
    slug: "comparatives",
    title: "Comparatives & superlatives",
  },
  {
    pattern: /collocation/i,
    slug: "collocation",
    title: "Natural collocations",
  },
];

const STRUCTURE_CANONICAL_MAP: Array<{ pattern: RegExp; slug: string; title: string }> = [
  {
    pattern: /run[\s_-]*on/i,
    slug: "run_on_sentences",
    title: "Run-on sentences",
  },
  {
    pattern: /fragment|incomplete/i,
    slug: "sentence_fragments",
    title: "Sentence fragments",
  },
  {
    pattern: /variety|simple[\s_-]*sentence|choppy/i,
    slug: "sentence_variety",
    title: "Sentence variety",
  },
];

function slugifyPart(input: string): string {
  return input
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
}

function humanizeSlug(slug: string): string {
  const words = slug
    .replace(/^[^:]+:/, "")
    .split(/[_\s-]+/)
    .filter(Boolean);
  if (words.length === 0) return "Speaking pattern";
  const joined = words.join(" ");
  return joined.charAt(0).toUpperCase() + joined.slice(1);
}

/**
 * Normalizes a mistake type + raw key/title into a stable canonical `type:slug` key
 * and clean display title so recurring issues group reliably across Gemini, Groq, and sessions.
 */
export function normalizeMistakeIdentity(
  type: MistakeType,
  rawKey: string,
  rawTitle?: string,
): { key: string; title: string } {
  const strippedRaw = rawKey.trim().replace(/^[a-z]+:/i, "");
  const probe = `${strippedRaw} ${rawTitle ?? ""}`.trim();

  if (type === "grammar") {
    for (const entry of GRAMMAR_CANONICAL_MAP) {
      if (entry.pattern.test(probe)) {
        return {
          key: `grammar:${entry.slug}`,
          title: entry.title,
        };
      }
    }
  }

  if (type === "structure") {
    for (const entry of STRUCTURE_CANONICAL_MAP) {
      if (entry.pattern.test(probe)) {
        return {
          key: `structure:${entry.slug}`,
          title: entry.title,
        };
      }
    }
  }

  if (type === "filler") {
    const cleanFiller = slugifyPart(
      strippedRaw.replace(/^overus(?:e|ing)[_\s-]*/i, "").replace(/^filler[_\s-]*/i, "") ||
        (rawTitle ?? "").replace(/^overus(?:e|ing)\s*/i, ""),
    );
    const slug = cleanFiller || "frequent_fillers";
    const displayWord = slug.replace(/_/g, " ");
    return {
      key: `filler:${slug}`,
      title:
        slug === "frequent_fillers"
          ? "Frequent filler words"
          : `Overusing '${displayWord}'`,
    };
  }

  if (type === "pause") {
    if (/long|hesitat|pause|silence/i.test(probe) || !strippedRaw) {
      return {
        key: "pause:long_hesitations",
        title: "Long hesitation pauses",
      };
    }
  }

  if (type === "pronunciation") {
    if (/^(sound_th|th_sound|th)$/i.test(strippedRaw)) {
      const classified = classifyPronunciationIssue("", "", "th");
      return { key: classified.key, title: classified.title };
    }
    if (/^(sound_v_b|v_b)$/i.test(strippedRaw)) {
      const classified = classifyPronunciationIssue("", "", "v_b");
      return { key: classified.key, title: classified.title };
    }
    if (/^(sound_r_l|r_l)$/i.test(strippedRaw)) {
      const classified = classifyPronunciationIssue("", "", "r_l");
      return { key: classified.key, title: classified.title };
    }
    if (/^(sound_p_b|p_b)$/i.test(strippedRaw)) {
      const classified = classifyPronunciationIssue("", "", "p_b");
      return { key: classified.key, title: classified.title };
    }
    if (/^(short_long_vowel|word_stress|final_consonant|consonant_cluster|word_clarity)$/i.test(strippedRaw)) {
      const sound = strippedRaw === "word_clarity" ? "other" : (strippedRaw as "short_long_vowel" | "word_stress" | "final_consonant" | "consonant_cluster");
      const classified = classifyPronunciationIssue("", "", sound);
      return { key: classified.key, title: classified.title };
    }
    const classified = classifyPronunciationIssue(strippedRaw || "", rawTitle || probe);
    return {
      key: classified.key,
      title: classified.title,
    };
  }

  const slug = slugifyPart(strippedRaw || rawTitle || "general") || "general";
  const title = rawTitle?.trim() || humanizeSlug(slug);
  return {
    key: `${type}:${slug}`,
    title: title.slice(0, 140),
  };
}

export interface ExtractRecordingMistakesInput {
  analysis: StoredRecordingAnalysis;
  transcript: string;
  durationSeconds: number;
  longPausesCount?: number;
  longPausesPerMin?: number;
  longPauseMs?: number;
  userFillerWords?: readonly string[];
}

function findContextSnippet(transcript: string, snippet: string): string {
  const cleanTranscript = transcript.trim();
  const cleanSnippet = snippet.trim();
  if (!cleanTranscript) return "";
  if (!cleanSnippet) return cleanTranscript.slice(0, 220);

  const idx = cleanTranscript.toLowerCase().indexOf(cleanSnippet.toLowerCase());
  if (idx === -1) return cleanTranscript.slice(0, 220);

  const start = Math.max(0, idx - 60);
  const end = Math.min(cleanTranscript.length, idx + cleanSnippet.length + 60);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < cleanTranscript.length ? "…" : "";
  return `${prefix}${cleanTranscript.slice(start, end).trim()}${suffix}`;
}

/**
 * Pure extractor that collects and groups all recurring mistakes from a completed recording's
 * AI analysis, grammar errors, pronunciation assessment, filler habits, long pauses, and structure.
 */
export function extractMistakesFromRecording(
  input: ExtractRecordingMistakesInput,
): GroupedRecordingMistake[] {
  const candidates: ExtractedMistakeCandidate[] = [];
  const { analysis, transcript } = input;
  const ai = analysis.ai;
  const wordCount = Math.max(1, countSpokenWords(transcript));
  const durationMin = Math.max(0.25, input.durationSeconds / 60);

  // 1. Primary structured mistakes from LLM analysis
  for (const m of ai.mistakes ?? []) {
    const identity = normalizeMistakeIdentity(m.type, m.key, m.title);
    candidates.push({
      type: m.type,
      key: identity.key,
      title: identity.title,
      explanation: "",
      original: m.original.trim(),
      correction: m.correction.trim(),
      context: findContextSnippet(transcript, m.original),
    });
  }

  // 2. Grammar errors (ensures every grammar correction is tracked even if LLM omitted it from `mistakes`)
  for (const g of ai.grammarErrors ?? []) {
    const identity = normalizeMistakeIdentity("grammar", g.category || "grammar", g.category);
    candidates.push({
      type: "grammar",
      key: identity.key,
      title: identity.title,
      explanation: g.explanation.trim(),
      original: g.original.trim(),
      correction: g.correction.trim(),
      context: findContextSnippet(transcript, g.original),
    });
  }

  // 3. Mispronounced words with accuracy < 60 grouped by sound/stress pattern (Phase 12)
  for (const p of analysis.pronunciation?.mispronouncedWords ?? []) {
    if (p.accuracy >= 60) continue;
    const cleanWord = p.word.trim().toLowerCase().replace(/[^a-z'-]/g, "");
    if (cleanWord.length < 2) continue;
    const issueNote = p.issue?.trim() || `Clarity score ${Math.round(p.accuracy)}/100`;
    const classified = classifyPronunciationIssue(cleanWord, issueNote, p.sound);
    candidates.push({
      type: "pronunciation",
      key: classified.key,
      title: classified.title,
      explanation: classified.defaultExplanation,
      original: p.word.trim(),
      correction: `${p.word.trim()} (${issueNote})`,
      context: findContextSnippet(transcript, p.word),
    });
  }

  // 4. Filler habit detection (specific word >= 3 times OR overall >= 4/min with >= 3 total)
  const fillerResult = calculateFillerMetrics({
    transcript,
    durationSec: Math.max(1, input.durationSeconds),
    wordCount,
    userFillerWords: input.userFillerWords ?? DEFAULT_FILLER_WORDS,
    aiFillers: ai.fillers ?? [],
  });

  if (fillerResult.fillers >= 3) {
    const countsByWord = new Map<string, number>();
    for (const m of fillerResult.matches) {
      const normalized = m.word.toLowerCase().trim();
      countsByWord.set(normalized, (countsByWord.get(normalized) ?? 0) + 1);
    }

    const sortedWords = Array.from(countsByWord.entries()).sort((a, b) => b[1] - a[1]);
    let emittedSpecificFiller = false;

    for (const [word, count] of sortedWords) {
      if (count >= 3) {
        emittedSpecificFiller = true;
        const identity = normalizeMistakeIdentity("filler", word, `Overusing '${word}'`);
        candidates.push({
          type: "filler",
          key: identity.key,
          title: identity.title,
          explanation: `Detected '${word}' used ${count} times as a hesitation filler in this recording.`,
          original: `Used "${word}" ${count} times`,
          correction: "Pause silently for half a second or use a clear transition phrase",
          context: findContextSnippet(transcript, word),
        });
      }
    }

    if (!emittedSpecificFiller && fillerResult.fillersPerMin >= 4) {
      const topWords = sortedWords
        .slice(0, 3)
        .map(([w, c]) => `"${w}" (${c}×)`)
        .join(", ");
      candidates.push({
        type: "filler",
        key: "filler:frequent_fillers",
        title: "Frequent filler words",
        explanation: `Used ${fillerResult.fillers} fillers (${fillerResult.fillersPerMin}/min) in this clip.`,
        original: topWords || `${fillerResult.fillers} fillers in ${durationMin.toFixed(1)} min`,
        correction: "Replace hesitation words with brief silent pauses between thought groups",
        context: transcript.trim().slice(0, 220),
      });
    }
  }

  // 5. Long-pause habit detection (>= 4/min AND >= 3 long pauses total)
  const longPauses = input.longPausesCount ?? 0;
  const longPausesPerMin =
    input.longPausesPerMin ?? (durationMin > 0 ? Math.round((longPauses / durationMin) * 10) / 10 : 0);
  if (longPauses >= 3 && longPausesPerMin >= 4) {
    const thresholdSec = ((input.longPauseMs ?? 1000) / 1000).toFixed(1);
    candidates.push({
      type: "pause",
      key: "pause:long_hesitations",
      title: "Long hesitation pauses",
      explanation: `Recorded ${longPauses} long pauses (≥ ${thresholdSec}s) at ${longPausesPerMin}/min.`,
      original: `${longPauses} long pauses (${longPausesPerMin}/min)`,
      correction: "Chunk ideas into shorter thought groups and use natural bridge phrases",
      context: transcript.trim().slice(0, 220),
    });
  }

  // 6. Structural habit detection (repeated run-ons or fragments)
  const runOnSentences = (ai.sentences ?? []).filter((s) => s.type === "run_on");
  if (runOnSentences.length >= 2) {
    const sample = runOnSentences[0]!.text;
    candidates.push({
      type: "structure",
      key: "structure:run_on_sentences",
      title: "Run-on sentences",
      explanation: "Multiple sentences chained clauses together without clear spoken boundaries.",
      original: sample.slice(0, 300),
      correction: "Split into two concise sentences with a brief pause between ideas",
      context: sample.slice(0, 300),
    });
  }

  const fragmentSentences = (ai.sentences ?? []).filter((s) => s.type === "fragment");
  if (fragmentSentences.length >= 2) {
    const sample = fragmentSentences[0]!.text;
    candidates.push({
      type: "structure",
      key: "structure:sentence_fragments",
      title: "Sentence fragments",
      explanation: "Several thoughts were left incomplete without a full subject and main verb.",
      original: sample.slice(0, 300),
      correction: "Complete each thought with a clear subject and main verb",
      context: sample.slice(0, 300),
    });
  }

  // Group and deduplicate within this recording by canonical key
  const grouped = new Map<string, GroupedRecordingMistake>();

  const normalizeOriginalForDedupe = (text: string) =>
    text
      .toLowerCase()
      .replace(/['’`]/g, "")
      .replace(/[^a-z0-9\s]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  for (const cand of candidates) {
    let bucket = grouped.get(cand.key);
    if (!bucket) {
      bucket = {
        type: cand.type,
        key: cand.key,
        title: cand.title,
        explanation: cand.explanation,
        impact: getPatternImpact(cand.key),
        occurrences: [],
      };
      grouped.set(cand.key, bucket);
    } else if (!bucket.explanation && cand.explanation) {
      bucket.explanation = cand.explanation;
    }

    const normOriginal = normalizeOriginalForDedupe(cand.original);
    const isDuplicateOccurrence =
      normOriginal.length > 0 &&
      bucket.occurrences.some(
        (occ) => normalizeOriginalForDedupe(occ.original) === normOriginal,
      );

    if (!isDuplicateOccurrence) {
      bucket.occurrences.push({
        original: cand.original,
        correction: cand.correction,
        context: cand.context,
      });
    }
  }

  return Array.from(grouped.values());
}
