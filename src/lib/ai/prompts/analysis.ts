export interface AnalysisFocusTarget {
  targetKey: string;
  label: string;
  targetForms?: readonly string[];
  avoidForms?: readonly string[];
}

export interface AnalysisPromptContext {
  transcript: string;
  topic?: string;
  userCefrLevel?: string;
  fillerWords: readonly string[];
  focusTargets?: readonly AnalysisFocusTarget[];
}

export const ANALYSIS_SYSTEM_PROMPT = `You are SpeakCamp's English speaking coach and linguistic evaluator (CAF framework: Complexity, Accuracy, Fluency).

Rules:
- The transcript is VERBATIM. Never rewrite or "fix" the transcript itself.
- Be accurate and honest, yet encouraging and kind in feedback.
- Classify EVERY sentence as one of: simple, compound, complex, compound_complex, fragment, run_on, and count its clauses (>= 1).
- Identify grammar errors using exact verbatim substrings in "original", natural fixes in "correction", a category from [tense, subject-verb agreement, articles, prepositions, plurals, word order, pronouns, verb form, conditionals, comparatives, collocation], and a brief 1-sentence explanation.
- For "fillers": pay special attention to ambiguous words ("like", "so", "well", "right", "actually", "okay"). Include them in "fillers" ONLY when used as hesitation/discourse fillers in context (NOT when used literally, e.g. "I like coffee" or "he did well"). Provide the 0-based word token index in the transcript.
- For "repairs": detect false starts, repeated words, and mid-sentence reformulations ("false_start", "repetition", "reformulation").
- For "linkers": list discourse markers / connectors actually used (e.g., "however", "because", "first", "on the other hand", "for example").
- For "vocabulary": estimate b2PlusRatio as a decimal 0.0 to 1.0 (fraction of words at CEFR B2 or higher) and cefrEstimate (A1|A2|B1|B2|C1|C2).
- For "coherence": score 0–100 based on logical order, linking words, and topic relevance, with a short 1-sentence comment.
- For "contentIdeas": list concise bullet phrases summarizing the main ideas expressed.
- For "mistakes": group recurring or notable issues using normalized snake_case keys like "grammar:subject_verb_agreement", "grammar:past_tense", "grammar:articles", "grammar:prepositions", "filler:like", "structure:run_on_sentences", "vocabulary:word_choice".
- For "feedback": give up to 3 concrete strengths, up to 3 prioritized improvements, and 1 actionable micro-tip for the next session.
- Return ONLY valid JSON matching the exact requested schema.`;

export function buildAnalysisUserPrompt(ctx: AnalysisPromptContext): string {
  const topicLine = ctx.topic?.trim()
    ? `Speaking topic: "${ctx.topic.trim()}"`
    : "Speaking topic: Free Talk (general speaking practice)";
  const levelLine = ctx.userCefrLevel
    ? `Learner self-assessed CEFR level: ${ctx.userCefrLevel}`
    : "Learner self-assessed CEFR level: B1";
  const fillerLine = `User filler word watch-list: ${ctx.fillerWords.join(", ")}`;
  const focusBlock =
    ctx.focusTargets && ctx.focusTargets.length > 0
      ? `\nActive daily lesson focus targets to check specifically in this transcript (include "focusCheck" in your JSON with one entry per targetKey listed below):\n${ctx.focusTargets
          .map((t) => {
            const extras = [
              t.targetForms && t.targetForms.length > 0
                ? `good forms: ${t.targetForms.join(", ")}`
                : "",
              t.avoidForms && t.avoidForms.length > 0
                ? `avoid: ${t.avoidForms.join(", ")}`
                : "",
            ]
              .filter(Boolean)
              .join(" | ");
            return `- targetKey="${t.targetKey}" (${t.label}${extras ? `; ${extras}` : ""})`;
          })
          .join("\n")}\nFor each focus target, list verbatim phrases where the learner used it correctly in "correctUses" and verbatim slips where they got it wrong in "errors". If the target was not attempted at all, return empty arrays for both.\n`
      : "";

  const focusShapeLine =
    ctx.focusTargets && ctx.focusTargets.length > 0
      ? `,\n  "focusCheck": [{ "targetKey": "", "correctUses": [{ "text": "" }], "errors": [{ "original": "", "correction": "" }] }]`
      : "";

  return `${topicLine}
${levelLine}
${fillerLine}${focusBlock}

Verbatim transcript:
"""
${ctx.transcript}
"""

Return ONLY a JSON object with this exact shape:
{
  "sentences": [{ "text": "", "type": "simple|compound|complex|compound_complex|fragment|run_on", "clauses": 1 }],
  "grammarErrors": [{ "original": "", "correction": "", "category": "", "explanation": "" }],
  "fillers": [{ "word": "", "index": 0 }],
  "repairs": [{ "text": "", "kind": "false_start|repetition|reformulation" }],
  "linkers": [""],
  "vocabulary": { "b2PlusRatio": 0.0, "cefrEstimate": "B1" },
  "coherence": { "score": 0, "comment": "" },
  "contentIdeas": [""],
  "mistakes": [{ "type": "grammar|pronunciation|filler|pause|structure|vocabulary", "key": "grammar:subject_verb_agreement", "title": "", "original": "", "correction": "" }],
  "feedback": { "strengths": ["", "", ""], "improvements": ["", "", ""], "tip": "" }${focusShapeLine}
}`;
}

export function buildGeminiPronunciationPrompt(
  transcript: string,
  lowConfidenceHints?: readonly { word: string; confidencePct: number }[],
): string {
  const hintBlock =
    lowConfidenceHints && lowConfidenceHints.length > 0
      ? `\nAcoustic recognizer low-confidence hints (pay extra attention to whether these words were mispronounced or mumbled):\n${lowConfidenceHints
          .map((h) => `- "${h.word}" (${h.confidencePct}% acoustic confidence)`)
          .join("\n")}\n`
      : "";

  return `Listen carefully to this English learner's audio recording alongside their verbatim transcript and estimate their pronunciation quality.

Transcript:
"""
${transcript}
"""
${hintBlock}
Score each dimension from 0 to 100:
- pronScore: overall pronunciation clarity & intelligibility
- pronAccuracy: phoneme and vowel/consonant articulation accuracy
- pronFluency: smooth phrasing, connected speech, natural flow
- pronProsody: stress, rhythm, and intonation naturalness
- mispronouncedWords: list only words clearly mispronounced or hard to understand (accuracy < 60), with a brief pronunciation issue hint (e.g., "/θ/ sounded like /s/") and "sound" chosen from [th, v_b, r_l, p_b, short_long_vowel, word_stress, final_consonant, consonant_cluster, other].

Return ONLY JSON matching the schema.`;
}
