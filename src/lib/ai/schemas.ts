import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import { CEFR_LEVELS, PRONUNCIATION_SOUND_CATEGORIES } from "@/types/domain";

export const SENTENCE_TYPES = [
  "simple",
  "compound",
  "complex",
  "compound_complex",
  "fragment",
  "run_on",
] as const;

export const REPAIR_KINDS = ["false_start", "repetition", "reformulation"] as const;

export const MISTAKE_TYPES = [
  "grammar",
  "pronunciation",
  "filler",
  "pause",
  "structure",
  "vocabulary",
] as const;

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

const PREFERRED_STRING_KEYS = [
  "text",
  "idea",
  "point",
  "word",
  "marker",
  "description",
  "title",
  "summary",
  "content",
  "value",
  "item",
  "message",
  "tip",
] as const;

/**
 * Extracts a clean string from either a primitive or an LLM-wrapped object
 * (e.g. Groq returning `{ "idea": "Visited Kyoto" }` instead of `"Visited Kyoto"`).
 */
export function extractStringFromUnknown(val: unknown): string {
  if (typeof val === "string") return val.trim();
  if (typeof val === "number" || typeof val === "boolean") return String(val);
  if (val && typeof val === "object" && !Array.isArray(val)) {
    const rec = val as Record<string, unknown>;
    for (const key of PREFERRED_STRING_KEYS) {
      if (typeof rec[key] === "string" && rec[key]!.trim().length > 0) {
        return rec[key]!.trim();
      }
    }
    for (const v of Object.values(rec)) {
      if (typeof v === "string" && v.trim().length > 0) {
        return v.trim();
      }
    }
  }
  return "";
}

/**
 * Coerces an array of strings (or object-wrapped strings, or a single string) into `string[]`.
 */
export function coerceStringArray(maxItems?: number) {
  return z.preprocess((raw) => {
    const items = Array.isArray(raw) ? raw : raw !== undefined && raw !== null ? [raw] : [];
    const cleaned = items
      .map(extractStringFromUnknown)
      .filter((s) => s.length > 0);
    return typeof maxItems === "number" ? cleaned.slice(0, maxItems) : cleaned;
  }, z.array(z.string()));
}

const safeString = (fallback = "") =>
  z.preprocess((raw) => {
    const extracted = extractStringFromUnknown(raw);
    return extracted || fallback;
  }, z.string());

const safeSentenceType = z.preprocess(
  (v) => extractStringFromUnknown(v) || "simple",
  z.string().transform((v) => {
    const clean = v.trim().toLowerCase().replace(/[\s-]+/g, "_");
    if ((SENTENCE_TYPES as readonly string[]).includes(clean)) {
      return clean as (typeof SENTENCE_TYPES)[number];
    }
    return "simple";
  }),
);

const safeRepairKind = z.preprocess(
  (v) => extractStringFromUnknown(v) || "reformulation",
  z.string().transform((v) => {
    const clean = v.trim().toLowerCase().replace(/[\s-]+/g, "_");
    if ((REPAIR_KINDS as readonly string[]).includes(clean)) {
      return clean as (typeof REPAIR_KINDS)[number];
    }
    return "reformulation";
  }),
);

const safeMistakeType = z.preprocess(
  (v) => extractStringFromUnknown(v) || "grammar",
  z.string().transform((v) => {
    const clean = v.trim().toLowerCase();
    if ((MISTAKE_TYPES as readonly string[]).includes(clean)) {
      return clean as (typeof MISTAKE_TYPES)[number];
    }
    return "grammar";
  }),
);

const safeCefr = z.preprocess(
  (v) => extractStringFromUnknown(v) || "B1",
  z.string().transform((v) => {
    const upper = v.trim().toUpperCase();
    if ((CEFR_LEVELS as readonly string[]).includes(upper)) {
      return upper as (typeof CEFR_LEVELS)[number];
    }
    return "B1";
  }),
);

/**
 * Zod schema validating the CAF analysis JSON output from `docs/04_METRICS.md §6`.
 * Resilient to open-weight LLMs (Groq) that occasionally wrap array items in objects.
 */
export const aiAnalysisSchema = z.object({
  sentences: z
    .preprocess(
      (raw) => (Array.isArray(raw) ? raw : []),
      z.array(
        z.object({
          text: safeString(""),
          type: safeSentenceType,
          clauses: z.coerce.number().int().min(1).max(20).catch(1),
        }),
      ),
    )
    .transform((arr) => arr.filter((s) => s.text.length > 0))
    .default([]),
  grammarErrors: z
    .preprocess(
      (raw) => (Array.isArray(raw) ? raw : []),
      z.array(
        z.object({
          original: safeString(""),
          correction: safeString(""),
          category: safeString("grammar"),
          explanation: safeString("Grammar correction."),
        }),
      ),
    )
    .transform((arr) => arr.filter((e) => e.original.length > 0 && e.correction.length > 0))
    .default([]),
  fillers: z
    .preprocess(
      (raw) => (Array.isArray(raw) ? raw : []),
      z.array(
        z.object({
          word: safeString(""),
          index: z.coerce.number().int().min(0).catch(0),
        }),
      ),
    )
    .transform((arr) => arr.filter((f) => f.word.length > 0))
    .default([]),
  repairs: z
    .preprocess(
      (raw) => (Array.isArray(raw) ? raw : []),
      z.array(
        z.object({
          text: safeString(""),
          kind: safeRepairKind,
        }),
      ),
    )
    .transform((arr) => arr.filter((r) => r.text.length > 0))
    .default([]),
  linkers: coerceStringArray().default([]),
  vocabulary: z
    .object({
      b2PlusRatio: z.coerce
        .number()
        .catch(0)
        .transform((v) => (v > 1 ? clamp(v / 100, 0, 1) : clamp(v, 0, 1))),
      cefrEstimate: safeCefr.catch("B1"),
    })
    .catch({ b2PlusRatio: 0, cefrEstimate: "B1" })
    .default({ b2PlusRatio: 0, cefrEstimate: "B1" }),
  coherence: z
    .object({
      score: z.coerce
        .number()
        .catch(70)
        .transform((v) => clamp(Math.round(v), 0, 100)),
      comment: safeString(""),
    })
    .catch({ score: 70, comment: "" })
    .default({ score: 70, comment: "" }),
  contentIdeas: coerceStringArray().default([]),
  mistakes: z
    .preprocess(
      (raw) => (Array.isArray(raw) ? raw : []),
      z.array(
        z.object({
          type: safeMistakeType,
          key: safeString("grammar:general").transform((v) =>
            v.toLowerCase().replace(/\s+/g, "_"),
          ),
          title: safeString(""),
          original: safeString(""),
          correction: safeString(""),
        }),
      ),
    )
    .transform((arr) => arr.filter((m) => m.title.length > 0))
    .default([]),
  feedback: z
    .object({
      strengths: coerceStringArray(5).default([]),
      improvements: coerceStringArray(5).default([]),
      tip: safeString(""),
    })
    .catch({ strengths: [], improvements: [], tip: "" })
    .default({ strengths: [], improvements: [], tip: "" }),
  focusCheck: z
    .preprocess(
      (raw) => (Array.isArray(raw) ? raw : undefined),
      z
        .array(
          z.object({
            targetKey: safeString(""),
            correctUses: z
              .preprocess(
                (raw) => (Array.isArray(raw) ? raw : []),
                z.array(z.object({ text: safeString("") })),
              )
              .transform((arr) => arr.filter((u) => u.text.length > 0))
              .default([]),
            errors: z
              .preprocess(
                (raw) => (Array.isArray(raw) ? raw : []),
                z.array(
                  z.object({
                    original: safeString(""),
                    correction: safeString(""),
                  }),
                ),
              )
              .transform((arr) => arr.filter((e) => e.original.length > 0))
              .default([]),
          }),
        )
        .transform((arr) => arr.filter((item) => item.targetKey.length > 0))
        .optional(),
    )
    .optional(),
});

const safePronunciationSound = z.preprocess((v) => {
  const s = extractStringFromUnknown(v).toLowerCase().replace(/[\s-]+/g, "_");
  if (!s) return undefined;
  return (PRONUNCIATION_SOUND_CATEGORIES as readonly string[]).includes(s) ? s : "other";
}, z.enum(PRONUNCIATION_SOUND_CATEGORIES).optional());

export const pronunciationEstimateSchema = z.object({
  pronScore: z.coerce
    .number()
    .catch(75)
    .transform((v) => clamp(Math.round(v), 0, 100)),
  pronAccuracy: z.coerce
    .number()
    .catch(75)
    .transform((v) => clamp(Math.round(v), 0, 100)),
  pronFluency: z.coerce
    .number()
    .catch(75)
    .transform((v) => clamp(Math.round(v), 0, 100)),
  pronProsody: z.coerce
    .number()
    .catch(75)
    .transform((v) => clamp(Math.round(v), 0, 100)),
  mispronouncedWords: z
    .array(
      z.object({
        word: z.string().trim().min(1),
        accuracy: z.coerce
          .number()
          .catch(50)
          .transform((v) => clamp(Math.round(v), 0, 100)),
        issue: z.string().trim().optional(),
        sound: safePronunciationSound,
      }),
    )
    .default([]),
});

export const geminiSttSchema = z.object({
  transcript: z.string().default(""),
});

/**
 * Gemini structured output JSON schema for CAF analysis (`responseSchema`).
 */
export const GEMINI_ANALYSIS_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    sentences: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          text: { type: Type.STRING },
          type: {
            type: Type.STRING,
            enum: [...SENTENCE_TYPES],
          },
          clauses: { type: Type.INTEGER },
        },
        required: ["text", "type", "clauses"],
      },
    },
    grammarErrors: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          original: { type: Type.STRING },
          correction: { type: Type.STRING },
          category: { type: Type.STRING },
          explanation: { type: Type.STRING },
        },
        required: ["original", "correction", "category", "explanation"],
      },
    },
    fillers: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          word: { type: Type.STRING },
          index: { type: Type.INTEGER },
        },
        required: ["word", "index"],
      },
    },
    repairs: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          text: { type: Type.STRING },
          kind: {
            type: Type.STRING,
            enum: [...REPAIR_KINDS],
          },
        },
        required: ["text", "kind"],
      },
    },
    linkers: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    vocabulary: {
      type: Type.OBJECT,
      properties: {
        b2PlusRatio: { type: Type.NUMBER },
        cefrEstimate: { type: Type.STRING, enum: [...CEFR_LEVELS] },
      },
      required: ["b2PlusRatio", "cefrEstimate"],
    },
    coherence: {
      type: Type.OBJECT,
      properties: {
        score: { type: Type.NUMBER },
        comment: { type: Type.STRING },
      },
      required: ["score", "comment"],
    },
    contentIdeas: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    mistakes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          type: { type: Type.STRING, enum: [...MISTAKE_TYPES] },
          key: { type: Type.STRING },
          title: { type: Type.STRING },
          original: { type: Type.STRING },
          correction: { type: Type.STRING },
        },
        required: ["type", "key", "title", "original", "correction"],
      },
    },
    feedback: {
      type: Type.OBJECT,
      properties: {
        strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
        improvements: { type: Type.ARRAY, items: { type: Type.STRING } },
        tip: { type: Type.STRING },
      },
      required: ["strengths", "improvements", "tip"],
    },
    focusCheck: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          targetKey: { type: Type.STRING },
          correctUses: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: { text: { type: Type.STRING } },
              required: ["text"],
            },
          },
          errors: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                original: { type: Type.STRING },
                correction: { type: Type.STRING },
              },
              required: ["original", "correction"],
            },
          },
        },
        required: ["targetKey", "correctUses", "errors"],
      },
    },
  },
  required: [
    "sentences",
    "grammarErrors",
    "fillers",
    "repairs",
    "linkers",
    "vocabulary",
    "coherence",
    "contentIdeas",
    "mistakes",
    "feedback",
  ],
};

export const GEMINI_PRONUNCIATION_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    pronScore: { type: Type.NUMBER },
    pronAccuracy: { type: Type.NUMBER },
    pronFluency: { type: Type.NUMBER },
    pronProsody: { type: Type.NUMBER },
    mispronouncedWords: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          word: { type: Type.STRING },
          accuracy: { type: Type.NUMBER },
          issue: { type: Type.STRING },
          sound: {
            type: Type.STRING,
            enum: [...PRONUNCIATION_SOUND_CATEGORIES],
          },
        },
        required: ["word", "accuracy"],
      },
    },
  },
  required: ["pronScore", "pronAccuracy", "pronFluency", "pronProsody", "mispronouncedWords"],
};

export const GEMINI_STT_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    transcript: { type: Type.STRING },
  },
  required: ["transcript"],
};

/**
 * Safely strips `<think>...</think>` reasoning blocks, Markdown JSON fences,
 * and surrounding text before parsing JSON from an LLM response.
 */
export function parseJsonLoose(rawText: string): unknown {
  const withoutThink = rawText.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const fenced = withoutThink.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fenced ? fenced[1]!.trim() : withoutThink;

  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    throw new Error("Could not locate valid JSON object in AI response.");
  }
}
