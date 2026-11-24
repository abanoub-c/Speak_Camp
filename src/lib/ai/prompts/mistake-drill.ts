import type { CefrLevel, DrillItemKind, MistakeType } from "@/types/domain";

export interface DrillPackPromptContext {
  mistakeType: MistakeType;
  mistakeKey: string;
  mistakeTitle: string;
  existingExplanation?: string;
  cefrLevel: CefrLevel;
  itemCount: number;
  pastOccurrences: Array<{
    original: string;
    correction: string;
    context?: string;
  }>;
}

export const MISTAKE_DRILL_SYSTEM_PROMPT = `You are SpeakCamp's English speaking coach designing a focused spoken practice drill to fix ONE specific recurring speaking habit or error.

Rules:
- Keep the explanation clear, practical, and encouraging (2-3 short sentences max, plain English).
- Provide exactly 3 natural spoken examples ("examples"), each with "sentence", the key "highlight" phrase, and a brief 1-sentence "note".
- Generate the requested number of spoken drill items ("items", between 5 and 10) matched to the learner's CEFR level.
- Mix all three item kinds across the drill:
  1. "say_sentence": Give a natural spoken sentence in "prompt" that practices the target pattern aloud. Put the same clean target sentence in "targetAnswer".
  2. "transform": Give a flawed or base sentence in "prompt" (inspired by the learner's real past mistakes when available) that the learner must fix/transform while speaking aloud. Put the ideal spoken correction in "targetAnswer", and a short clue in "hint" (do NOT give away the whole answer in the hint).
  3. "mini_talk": Give a short 20-30 second speaking prompt in "prompt" requiring the learner to use the target pattern naturally in their own words (or speak smoothly without the target filler/long pause). Set "targetSeconds": 25 and put a brief model response idea in "targetAnswer".
- Every item must be comfortable to speak aloud in a single breath or short turn.
- Return ONLY valid JSON matching the exact schema.`;

export function buildMistakeDrillUserPrompt(ctx: DrillPackPromptContext): string {
  const safeCount = Math.max(5, Math.min(10, Math.round(ctx.itemCount)));
  const sayCount = Math.max(2, Math.floor(safeCount * 0.35));
  const miniCount = safeCount >= 7 ? 2 : 1;
  const transformCount = Math.max(2, safeCount - sayCount - miniCount);

  const pastLines =
    ctx.pastOccurrences.length > 0
      ? ctx.pastOccurrences
          .slice(0, 5)
          .map(
            (o, i) =>
              `  ${i + 1}. Said: "${o.original}" -> Better: "${o.correction}"${o.context ? ` (context: "${o.context.slice(0, 120)}")` : ""}`,
          )
          .join("\n")
      : "  (No past sentence samples yet — craft realistic everyday speaking scenarios.)";

  return `Target mistake:
- Type: ${ctx.mistakeType}
- Key: ${ctx.mistakeKey}
- Title: ${ctx.mistakeTitle}
${ctx.existingExplanation ? `- Existing note: ${ctx.existingExplanation}` : ""}
- Learner CEFR level: ${ctx.cefrLevel}

Learner's past real errors on this pattern:
${pastLines}

Create exactly ${safeCount} spoken drill items:
- ${sayCount} items with kind "say_sentence"
- ${transformCount} items with kind "transform"
- ${miniCount} item(s) with kind "mini_talk" (targetSeconds: 25)

Return ONLY a JSON object with this exact shape:
{
  "explanation": "Clear 2-3 sentence speaking rule or coaching guide.",
  "examples": [
    { "sentence": "...", "highlight": "...", "note": "..." },
    { "sentence": "...", "highlight": "...", "note": "..." },
    { "sentence": "...", "highlight": "...", "note": "..." }
  ],
  "items": [
    {
      "id": "item-1",
      "kind": "say_sentence",
      "instruction": "Say this sentence aloud smoothly and clearly.",
      "prompt": "...",
      "hint": "...",
      "targetAnswer": "...",
      "targetSeconds": 15
    }
  ]
}`;
}

export interface DrillEvalPromptContext {
  mistakeType: MistakeType;
  mistakeKey: string;
  mistakeTitle: string;
  itemKind: DrillItemKind;
  instruction: string;
  itemPrompt: string;
  targetAnswer: string;
  transcript: string;
  durationSeconds: number;
  longPauseCount: number;
  longPauseThresholdMs: number;
  fillerWordCount: number;
  targetFillerWord?: string | null;
}

export const DRILL_EVAL_SYSTEM_PROMPT = `You are SpeakCamp's strict-but-encouraging English speaking drill evaluator.
You evaluate ONE spoken drill attempt against ONE targeted mistake pattern.

Evaluation rules:
- Focus primarily on whether the learner successfully demonstrated the TARGET rule/habit in their spoken transcript.
- Ignore minor transcription punctuation differences, capitalization, or harmless contractions ("don't" vs "do not").
- For "say_sentence": pass if the learner accurately spoke the sentence with the target grammar/structure/word intact (score >= 75).
- For "transform": pass if the learner correctly fixed/transformed the prompt sentence and avoided the target mistake (score >= 75). Minor natural synonyms are fine if grammatically accurate.
- For "mini_talk": pass if the learner spoke at least 15 words addressing the prompt while applying the target rule/habit accurately (score >= 75).
- For "filler" habits: fail if the learner used the target filler word repeatedly during this short drill.
- For "pause" habits: consider the measured long pause count; fail if multiple long hesitation pauses disrupted a short drill.
- For "pronunciation" habits: check whether STT recognized the target word(s) cleanly in context; give clear articulation advice if misheard or omitted.
- Always give concise, encouraging 1-2 sentence "feedback" and a clean "improvedSentence" model.
- Return ONLY valid JSON matching the exact schema.`;

export function buildDrillEvalUserPrompt(ctx: DrillEvalPromptContext): string {
  const habitMetrics = [
    `Duration: ${ctx.durationSeconds.toFixed(1)}s`,
    `Long pauses (>= ${ctx.longPauseThresholdMs}ms): ${ctx.longPauseCount}`,
    ctx.targetFillerWord
      ? `Target filler word "${ctx.targetFillerWord}" count in transcript: ${ctx.fillerWordCount}`
      : `Detected filler count: ${ctx.fillerWordCount}`,
  ].join(" | ");

  return `Target mistake being drilled:
- Type: ${ctx.mistakeType}
- Key: ${ctx.mistakeKey}
- Title: ${ctx.mistakeTitle}

Drill item:
- Kind: ${ctx.itemKind}
- Instruction: ${ctx.instruction}
- Prompt shown to learner: "${ctx.itemPrompt}"
- Reference target answer: "${ctx.targetAnswer || "(open-ended response applying the target skill)"}"

Learner's verbatim spoken transcript:
"""
${ctx.transcript}
"""

Measured speech signals: ${habitMetrics}

Return ONLY a JSON object with this exact shape:
{
  "passed": true,
  "score": 88,
  "feedback": "Short, specific, encouraging feedback.",
  "improvedSentence": "Clean natural phrasing model."
}`;
}
