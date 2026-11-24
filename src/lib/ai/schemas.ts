import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import { CEFR_LEVELS } from "@/types/domain";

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

const safeSentenceType = z
  .string()
  .transform((v) => {
    const clean = v.trim().toLowerCase().replace(/[\s-]+/g, "_");
    if ((SENTENCE_TYPES as readonly string[]).includes(clean)) {
      return clean as (typeof SENTENCE_TYPES)[number];
    }
    return "simple";
  });

const safeRepairKind = z
  .string()
  .transform((v) => {
    const clean = v.trim().toLowerCase().replace(/[\s-]+/g, "_");
    if ((REPAIR_KINDS as readonly string[]).includes(clean)) {
      return clean as (typeof REPAIR_KINDS)[number];
    }
    return "reformulation";
  });

const safeMistakeType = z
  .string()
  .transform((v) => {
    const clean = v.trim().toLowerCase();
    if ((MISTAKE_TYPES as readonly string[]).includes(clean)) {
      return clean as (typeof MISTAKE_TYPES)[number];
    }
    return "grammar";
  });

const safeCefr = z
  .string()
  .transform((v) => {
    const upper = v.trim().toUpperCase();
    if ((CEFR_LEVELS as readonly string[]).includes(upper)) {
      return upper as (typeof CEFR_LEVELS)[number];
    }
    return "B1";
  });

/**
 * Zod schema validating the CAF analysis JSON output from `docs/04_METRICS.md §6`.
 */
export const aiAnalysisSchema = z.object({
  sentences: z
    .array(
      z.object({
        text: z.string().trim().min(1),
        type: safeSentenceType,
        clauses: z.coerce.number().int().min(1).max(20).catch(1),
      }),
    )
    .default([]),
  grammarErrors: z
    .array(
      z.object({
        original: z.string().trim().min(1),
        correction: z.string().trim().min(1),
        category: z.string().trim().min(1).default("grammar"),
        explanation: z.string().trim().min(1).default("Grammar correction."),
      }),
    )
    .default([]),
  fillers: z
    .array(
      z.object({
        word: z.string().trim().min(1),
        index: z.coerce.number().int().min(0).catch(0),
      }),
    )
    .default([]),
  repairs: z
    .array(
      z.object({
        text: z.string().trim().min(1),
        kind: safeRepairKind,
      }),
    )
    .default([]),
  linkers: z.array(z.string().trim().min(1)).default([]),
  vocabulary: z
    .object({
      b2PlusRatio: z.coerce
        .number()
        .catch(0)
        .transform((v) => (v > 1 ? clamp(v / 100, 0, 1) : clamp(v, 0, 1))),
      cefrEstimate: safeCefr.catch("B1"),
    })
    .default({ b2PlusRatio: 0, cefrEstimate: "B1" }),
  coherence: z
    .object({
      score: z.coerce
        .number()
        .catch(70)
        .transform((v) => clamp(Math.round(v), 0, 100)),
      comment: z.string().trim().default(""),
    })
    .default({ score: 70, comment: "" }),
  contentIdeas: z.array(z.string().trim().min(1)).default([]),
  mistakes: z
    .array(
      z.object({
        type: safeMistakeType,
        key: z
          .string()
          .trim()
          .min(1)
          .transform((v) => v.toLowerCase().replace(/\s+/g, "_")),
        title: z.string().trim().min(1),
        original: z.string().trim().default(""),
        correction: z.string().trim().default(""),
      }),
    )
    .default([]),
  feedback: z
    .object({
      strengths: z.array(z.string().trim().min(1)).max(5).default([]),
      improvements: z.array(z.string().trim().min(1)).max(5).default([]),
      tip: z.string().trim().default(""),
    })
    .default({ strengths: [], improvements: [], tip: "" }),
});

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
