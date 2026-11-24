/**
 * Prompts for strictly VERBATIM speech-to-text transcription.
 * Fillers, false starts, repetitions, and grammar mistakes MUST be preserved.
 */

export const GEMINI_VERBATIM_STT_PROMPT = `Transcribe the spoken English in this audio recording STRICTLY VERBATIM.

Rules:
1. Keep ALL filler words and hesitation sounds exactly as spoken: "um", "uh", "er", "ah", "hmm", "like", "you know", "I mean", "so", "actually", "basically", "well", "right", "okay".
2. Keep ALL false starts, stutters, repeated words, and self-corrections (e.g. "I was— I went to the, um, the store").
3. NEVER fix grammar mistakes, verb tenses, missing articles, or awkward phrasing. Write exactly what the speaker said.
4. Add natural sentence punctuation (periods, commas, question marks) so clauses are readable, without removing or altering spoken words.
5. If there is no intelligible speech, return an empty string "".

Return JSON with a single field: { "transcript": "..." }.`;

/**
 * Short verbatim conditioning prompt for Whisper-family STT models (e.g. Groq Whisper).
 * Whisper uses the prompt as stylistic context: showing disfluencies encourages verbatim output.
 */
export const GROQ_WHISPER_VERBATIM_PROMPT =
  "Um, uh, er, ah, hmm, like, you know, I mean, so, basically, actually, well, right, okay. Transcribe verbatim including hesitations, repeated words, and false starts.";
