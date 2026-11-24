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
}

export const SHADOWING_SCRIPT_SYSTEM_PROMPT = `You are an expert English pronunciation and speaking coach writing natural 1-minute spoken shadowing scripts.
Write realistic, engaging first-person spoken English that sounds like a real person talking aloud (never an essay or bullet list).
Strict rules:
- Match the requested CEFR level strictly in vocabulary, grammar complexity, and sentence length.
- Stay within ±12% of the target word count so the script takes about 55–65 seconds when spoken aloud.
- Use natural spoken contractions and clear punctuation (periods, commas, question marks) so rhythm and pausing are easy to shadow.
- Do NOT include stage directions, brackets like [pause], speaker labels, titles inside the script, bullet points, or markdown formatting.
- Return ONLY valid JSON matching the schema: {"title": string, "script": string}.`;

export function buildShadowingScriptUserPrompt(input: ShadowingScriptPromptInput): string {
  const budget = SHADOWING_CEFR_WORD_BUDGETS[input.cefrLevel];
  const accentInfo = SHADOWING_ACCENT_META[input.accent];

  return [
    `Topic: ${input.topic}`,
    `CEFR Level: ${input.cefrLevel}`,
    `Target word count: ~${budget} words (approximately 60 seconds spoken aloud)`,
    `Accent / variety: ${accentInfo.styleHint} (use natural idioms and spelling for this variety)`,
    `Return JSON with a short engaging "title" (max 80 chars) and the plain spoken "script".`,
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
