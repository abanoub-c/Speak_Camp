import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import {
  SHADOWING_ACCENT_META,
  SHADOWING_CEFR_WORD_BUDGETS,
} from "@/features/shadowing/constants";
import type { CefrLevel, ShadowingAccent } from "@/types/domain";

export interface ShadowingScriptPromptInput {
  topic: string;
  cefrLevel: CefrLevel;
  accent: ShadowingAccent;
  /** Target words per minute (= target word count for a 60-second clip). */
  targetWpm?: number;
}

export const SHADOWING_SCRIPT_SYSTEM_PROMPT = `You are an expert English pronunciation and speaking coach writing natural 1-minute spoken shadowing scripts.
Write realistic, engaging first-person spoken English that sounds like a real person talking aloud (never an essay or bullet list).
Strict rules:
- Match the requested CEFR level strictly in vocabulary, grammar complexity, and sentence length.
- Hit the requested word count closely (within ±6% of the target word count) so the spoken clip lasts right around 60 seconds at the chosen WPM. Count every word carefully before responding.
- Use natural spoken contractions and clear punctuation (periods, commas, question marks) so rhythm and pausing are easy to shadow.
- Keep sentences naturally breathable (about 8–18 words each) with natural transitions between thoughts.
- Do NOT include stage directions, brackets like [pause], speaker labels, titles inside the script, bullet points, or markdown formatting.
- Return ONLY valid JSON matching the schema: {"title": string, "script": string}.`;

export function buildShadowingScriptUserPrompt(input: ShadowingScriptPromptInput): string {
  const targetWords = input.targetWpm ?? SHADOWING_CEFR_WORD_BUDGETS[input.cefrLevel];
  const minWords = Math.max(70, targetWords - 6);
  const maxWords = targetWords + 8;
  const accentInfo = SHADOWING_ACCENT_META[input.accent];

  return [
    `Topic: ${input.topic}`,
    `CEFR Level: ${input.cefrLevel}`,
    `Target speaking pace: ${targetWords} words per minute (WPM)`,
    `Strict word count: ${minWords}–${maxWords} words (aim right at ${targetWords} words so the spoken clip lasts ~60 seconds at ${targetWords} WPM).`,
    `Accent / variety: ${accentInfo.styleHint} (use natural idioms and spelling for this variety).`,
    `Return JSON with a short engaging "title" (max 80 chars) and the plain spoken "script".`,
  ].join("\n");
}

/**
 * Builds a single-pass refinement prompt when the initial script drifts more than ±10%
 * from the target word count.
 */
export function buildShadowingScriptAdjustmentPrompt(input: {
  title: string;
  script: string;
  currentWords: number;
  targetWords: number;
  cefrLevel: CefrLevel;
  accent: ShadowingAccent;
}): string {
  const accentInfo = SHADOWING_ACCENT_META[input.accent];
  const direction =
    input.currentWords < input.targetWords
      ? `expand it naturally by about ${input.targetWords - input.currentWords} words with concrete details or one extra conversational thought`
      : `trim it naturally by about ${input.currentWords - input.targetWords} words while keeping a smooth ending`;

  return [
    `Adjust this ${input.cefrLevel} (${accentInfo.styleHint}) shadowing script to hit the 1-minute target word count.`,
    `Current word count: ${input.currentWords} words.`,
    `Target word count: ${input.targetWords} words (strictly between ${Math.max(70, input.targetWords - 6)} and ${input.targetWords + 8} words).`,
    `Task: ${direction}. Keep the exact same topic, natural spoken tone, CEFR ${input.cefrLevel} vocabulary, and clean punctuation.`,
    `Title: ${input.title}`,
    `Script:`,
    input.script,
    ``,
    `Return ONLY valid JSON: {"title": string, "script": string}.`,
  ].join("\n");
}

export const GEMINI_SHADOWING_SCRIPT_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    script: { type: Type.STRING },
  },
  required: ["title", "script"],
};

export const shadowingScriptResponseSchema = z.object({
  title: z.string().trim().min(1).max(160),
  script: z.string().trim().min(20).max(4000),
});
