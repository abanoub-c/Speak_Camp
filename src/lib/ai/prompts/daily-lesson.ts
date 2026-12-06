import type { CefrLevel, LessonKind, LessonSource } from "@/types/domain";

export interface DailyLessonPromptContext {
  source: LessonSource;
  kind: LessonKind;
  targetKey: string;
  title: string;
  cefrLevel: CefrLevel;
  reasonSummary: string;
  existingExplanation?: string;
  chunkHint?: string | null;
  pastOccurrences: Array<{
    recordingId: string | null;
    original: string;
    correction: string;
    context?: string;
  }>;
  recentTranscriptSnippets: Array<{
    recordingId: string;
    text: string;
  }>;
}

export const DAILY_LESSON_SYSTEM_PROMPT = `You are SpeakCamp's English speaking coach designing ONE crisp, motivating 6-minute Daily Lesson.

Structure (5 steps):
1. "notice": Show ONE short real sentence from the learner (use their exact past error if provided, or pick a short sentence from their recent transcripts where today's growth skill would shine). Include the clean "correction" and a friendly 1-sentence "contextNote".
2. "tryIt": Prompt the learner to fix or upgrade that sentence themselves FIRST before seeing the explanation. "hint" MUST guide them without giving away the exact answer.
3. "learn": Give a clear 1-2 sentence "rule" (plain English, no heavy jargon), an optional short reusable "chunk" phrase, and exactly 3 natural spoken "examples" (each with sentence, highlight, and 1-sentence note).
4. "practice": Give exactly 5 short spoken items mixing "say_sentence" (2-3 items) and "transform" (2-3 items), matched to the learner's CEFR level. Each item must be comfortable to say aloud in one breath.
5. "useIt": Give a 60-second spontaneous speaking prompt ("targetSeconds": 60) that naturally requires using today's target at least twice, plus a brief "modelIdea".
6. "focus": Give a short "label" (under 50 chars), "targetForms" (phrases/forms that show good use), and "avoidForms" (slips to watch out for) so SpeakCamp can spot this target inside the learner's normal speaking sessions later today.

Return ONLY valid JSON matching the exact schema.`;

export function buildDailyLessonUserPrompt(ctx: DailyLessonPromptContext): string {
  const occBlock =
    ctx.pastOccurrences.length > 0
      ? ctx.pastOccurrences
          .slice(0, 4)
          .map(
            (o, i) =>
              `  ${i + 1}. Said: "${o.original}" -> Better: "${o.correction}"${o.context ? ` (context: "${o.context.slice(0, 120)}")` : ""}`,
          )
          .join("\n")
      : "  (None recorded yet)";

  const snippetBlock =
    ctx.recentTranscriptSnippets.length > 0
      ? ctx.recentTranscriptSnippets
          .slice(0, 3)
          .map((s, i) => `  ${i + 1}. "${s.text.slice(0, 220)}"`)
          .join("\n")
      : "  (No recent transcripts yet — use a realistic everyday sentence.)";

  return `Daily Lesson Target:
- Source: ${ctx.source} (${ctx.source === "fix" ? "fixing a recurring speaking pattern" : "teaching a new high-value speaking skill"})
- Kind: ${ctx.kind}
- Target Key: ${ctx.targetKey}
- Title: ${ctx.title}
- Learner CEFR level: ${ctx.cefrLevel}
- Why picked today: ${ctx.reasonSummary}
${ctx.existingExplanation ? `- Reference rule: ${ctx.existingExplanation}` : ""}
${ctx.chunkHint ? `- Key chunk/frame: ${ctx.chunkHint}` : ""}

Learner's past real mistakes on this pattern:
${occBlock}

Learner's recent spoken sentences (use one in "notice.yourSentence" for growth lessons if natural):
${snippetBlock}

Return ONLY a JSON object with this exact shape:
{
  "notice": {
    "yourSentence": "...",
    "correction": "...",
    "contextNote": "..."
  },
  "tryIt": {
    "instruction": "Say the sentence aloud with the fix before checking the answer.",
    "hint": "..."
  },
  "learn": {
    "rule": "1-2 short plain sentences.",
    "chunk": "Optional short reusable phrase or null",
    "examples": [
      { "sentence": "...", "highlight": "...", "note": "..." },
      { "sentence": "...", "highlight": "...", "note": "..." },
      { "sentence": "...", "highlight": "...", "note": "..." }
    ]
  },
  "practice": [
    {
      "id": "p-1",
      "kind": "say_sentence",
      "instruction": "Say this sentence aloud smoothly.",
      "prompt": "...",
      "hint": "...",
      "targetAnswer": "...",
      "targetSeconds": 15
    }
  ],
  "useIt": {
    "prompt": "Speak for 60 seconds about ...",
    "targetSeconds": 60,
    "modelIdea": "..."
  },
  "focus": {
    "label": "Short focus chip label",
    "targetForms": ["..."],
    "avoidForms": ["..."]
  }
}`;
}
