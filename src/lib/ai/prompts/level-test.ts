import type { ComputedLevelTestResult } from "@/lib/metrics/cefr-scoring";
import type { LevelTestPartKey, LevelTestPromptPayload } from "@/types/domain";

export const LEVEL_TEST_RUBRIC_SYSTEM_PROMPT = `You are a certified CEFR / IELTS / TOEFL English speaking examiner.
Score the learner's spoken response strictly, fairly, and consistently against international CEFR speaking descriptors (A1 to C2).
Return ONLY valid JSON matching the exact requested keys. Never invent content the speaker did not say.`;

export function buildTaskRubricUserPrompt(params: {
  partKey: LevelTestPartKey;
  prompt: LevelTestPromptPayload;
  transcript: string;
}): string {
  const { partKey, prompt, transcript } = params;
  const bullets =
    prompt.bulletPoints && prompt.bulletPoints.length > 0
      ? `Required bullet points:\n${prompt.bulletPoints.map((b, i) => `${i + 1}. ${b}`).join("\n")}`
      : "";

  const summaryBlock =
    partKey === "listen_summarize" && prompt.expectedIdeas && prompt.expectedIdeas.length > 0
      ? [
          `Original audio talk script:\n"""${prompt.audioScript ?? ""}"""`,
          `Expected key ideas to capture:\n${prompt.expectedIdeas.map((idea, i) => `${i + 1}. ${idea}`).join("\n")}`,
          `Also score:`,
          `- "contentRetentionScore" (0-100): what % of the expected key ideas the speaker accurately conveyed.`,
          `- "paraphraseScore" (0-100): how effectively the speaker expressed the ideas in their own words (rather than copying fragments or missing meaning).`,
          `- "retainedIdeas": array of short strings for ideas captured.`,
          `- "missedIdeas": array of short strings for key ideas missed.`,
        ].join("\n\n")
      : "";

  return [
    `Task type: ${partKey}`,
    `Prompt shown to learner: "${prompt.promptText}"`,
    bullets,
    summaryBlock,
    `Learner's verbatim spoken transcript:\n"""${transcript}"""`,
    `Return ONLY a JSON object with:`,
    `{`,
    `  "relevanceScore": number (0-100, how directly and thoughtfully the response answers the prompt),`,
    `  "lexicalRangeScore": number (0-100, CEFR vocabulary precision, collocations, idiomatic control: A1=10, A2=30, B1=50, B2=70, C1=86, C2=96),`,
    `  "taskCompletionScore": number (0-100, depth, completeness, covering required points & examples),`,
    partKey === "listen_summarize"
      ? `  "contentRetentionScore": number (0-100),\n  "paraphraseScore": number (0-100),\n  "retainedIdeas": string[],\n  "missedIdeas": string[],`
      : "",
    `  "comment": string (1-2 concise, encouraging examiner sentences)` ,
    `}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export const LEVEL_TEST_COACH_SYSTEM_PROMPT = `You are SpeakCamp's friendly, data-driven speaking coach.
Given a learner's verified CEFR Speaking Level Test numbers, produce a concise, motivating coaching roadmap.
Be specific with numbers, warm and encouraging, never shaming. Return ONLY valid JSON.`;

export function buildCoachRoadmapUserPrompt(params: {
  result: ComputedLevelTestResult;
  mode: "full" | "quick";
  sampleHighlights: string[];
}): string {
  const { result, mode, sampleHighlights } = params;
  const skillSummary = result.skillList
    .map(
      (s) =>
        `- ${s.label}: ${s.score}/100 (${s.subLevel}, ${s.bandProgressPct}% in ${s.cefrLevel}${s.isBottleneck ? " [BOTTLENECK]" : ""})`,
    )
    .join("\n");

  const benchmarkSummary = result.metricBenchmarks
    .map(
      (b) =>
        `- ${b.label}: ${b.userValue} ${b.unit} (achieves ${b.achievedCefr}; current ${result.placement.cefrLevel} target ${b.currentBandTargetLabel}${b.nextBandTargetLabel ? `; next ${result.placement.nextCefrLevel} target ${b.nextBandTargetLabel}` : ""})`,
    )
    .join("\n");

  return [
    `Test mode: ${mode === "full" ? "Full Verified Speaking Test (5 parts)" : "Quick Level Check (3 parts)"}`,
    `Overall Result: ${result.overallScore}/100 -> ${result.placement.cefrLevel} (${result.placement.subLevel}, ${result.placement.bandProgressPct}% through ${result.placement.cefrLevel}${result.placement.nextCefrLevel ? `, ${result.placement.pointsToNextLevel} pts away from ${result.placement.nextCefrLevel}` : ""})`,
    `World Equivalents: IELTS ~${result.equivalents.ielts}, TOEFL ~${result.equivalents.toefl}/30, GSE ~${result.equivalents.gse}/90`,
    result.guardrailApplied && result.bottleneckSkillKey
      ? `Weakest-Link Guardrail active: Raw weighted average was ${result.rawWeightedScore}/100, capped by ${result.bottleneckSkillKey}.`
      : `Balanced profile across core pillars.`,
    `Skill Pillars:\n${skillSummary}`,
    `Standard Metric Benchmarks:\n${benchmarkSummary}`,
    sampleHighlights.length > 0
      ? `Observed patterns from transcripts:\n${sampleHighlights.map((h) => `- ${h}`).join("\n")}`
      : "",
    `Return ONLY a JSON object with:`,
    `{`,
    `  "headline": string (1 crisp sentence summarizing their verified level & closeness to next level),`,
    `  "strengths": string[] (2-3 concrete strengths referencing their real metrics),`,
    `  "bottlenecks": string[] (1-2 specific bottlenecks holding back the next CEFR level),`,
    `  "nextLevelPlan": string[] (3 concrete, actionable practice steps inside SpeakCamp—Shadowing, Repeat Talk, Fix Mistakes),`,
    `  "recommendedCampFocus": string (1 short sentence describing the ideal 14-30 day Camp to reach ${result.placement.nextCefrLevel ?? "C2 mastery"})`,
    `}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
