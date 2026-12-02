import type { CefrLevel, ShadowingAccent } from "@/types/domain";

/**
 * Target ~1-minute script word budgets (= default target WPM) by CEFR level (`docs/03_ARCHITECTURE.md §5.2`).
 */
export const SHADOWING_CEFR_WORD_BUDGETS: Record<CefrLevel, number> = {
  A1: 90,
  A2: 105,
  B1: 125,
  B2: 140,
  C1: 150,
  C2: 160,
};

export const SHADOWING_WPM_MIN = 85;
export const SHADOWING_WPM_MAX = 180;
export const SHADOWING_WPM_STEP = 5;

export const SHADOWING_WPM_PRESETS = [
  { wpm: 100, label: "Slow", hint: "Clear learner pace" },
  { wpm: 125, label: "Learner", hint: "Balanced B1 flow" },
  { wpm: 145, label: "Natural", hint: "Everyday native speed" },
  { wpm: 165, label: "Fluent", hint: "Brisk conversational" },
] as const;

/** Free AI 1-minute TTS generations per local day (`docs/01_PRD.md §3.6`). */
export const AI_TTS_DAILY_FREE_QUOTA = 3;

export const SHADOWING_PLAYBACK_RATES = [0.5, 0.75, 0.85, 1, 1.15, 1.25] as const;

export const SHADOWING_ACCENT_META: Record<
  ShadowingAccent,
  { label: string; shortLabel: string; styleHint: string }
> = {
  US: { label: "American (US)", shortLabel: "US", styleHint: "General American English" },
  UK: { label: "British (UK)", shortLabel: "UK", styleHint: "Modern Southern British English" },
  AU: { label: "Australian (AU)", shortLabel: "AU", styleHint: "General Australian English" },
  CA: { label: "Canadian (CA)", shortLabel: "CA", styleHint: "Standard Canadian English" },
  IN: { label: "Indian (IN)", shortLabel: "IN", styleHint: "Educated Indian English" },
  IE: { label: "Irish (IE)", shortLabel: "IE", styleHint: "Standard Irish English" },
  Other: { label: "International", shortLabel: "Intl", styleHint: "Clear international English" },
};

export interface AiVoiceOption {
  id: string;
  label: string;
  gender: "female" | "male";
  tone: string;
  description: string;
  previewText: string;
}

/**
 * Curated natural English voices supported across both Gemini TTS (`gemini-2.5-flash-preview-tts`)
 * and Deepgram Aura-2 24 kHz lossless WAV synthesis.
 */
export const AI_VOICE_CATALOG: readonly AiVoiceOption[] = [
  {
    id: "Sulafat",
    label: "Sulafat",
    gender: "female",
    tone: "Warm & natural",
    description: "Friendly, lifelike conversational voice with smooth, clear phrasing.",
    previewText: "Hi, I'm Sulafat. Let's practice smooth, natural English together today.",
  },
  {
    id: "Iapetus",
    label: "Iapetus",
    gender: "male",
    tone: "Crisp & studio-clear",
    description: "Clean, well-articulated male voice with relaxed, easy-to-follow cadence.",
    previewText: "Hello, I'm Iapetus. Follow my clear rhythm and speak right along with me.",
  },
  {
    id: "Kore",
    label: "Kore",
    gender: "female",
    tone: "Firm & clear",
    description: "Crisp articulation, great for presentations and business shadowing.",
    previewText: "Hi, I'm Kore. Ready to practice clear, confident English together?",
  },
  {
    id: "Puck",
    label: "Puck",
    gender: "male",
    tone: "Upbeat & conversational",
    description: "Natural everyday rhythm for casual dialogues and travel.",
    previewText: "Hey there, I'm Puck! Let's jump into natural everyday English.",
  },
  {
    id: "Erinome",
    label: "Erinome",
    gender: "female",
    tone: "Articulate & calm",
    description: "Gentle, crystal-clear delivery ideal for pronunciation and storytelling.",
    previewText: "Hello, I'm Erinome. Take a calm breath and shadow each phrase with me.",
  },
  {
    id: "Rasalgethi",
    label: "Rasalgethi",
    gender: "male",
    tone: "Deep & approachable",
    description: "Warm, comfortable narrator tone with steady pacing and clarity.",
    previewText: "Hey, I'm Rasalgethi. Let's build effortless flow one sentence at a time.",
  },
  {
    id: "Zephyr",
    label: "Zephyr",
    gender: "female",
    tone: "Bright & smooth",
    description: "Warm, steady cadence that is easy to shadow sentence by sentence.",
    previewText: "Hello, I'm Zephyr. Relax your pace and shadow right along with me.",
  },
  {
    id: "Charon",
    label: "Charon",
    gender: "male",
    tone: "Calm & informative",
    description: "Measured documentary-style delivery for news and technical topics.",
    previewText: "Hello, I'm Charon. Follow my steady, measured cadence as we practice.",
  },
  {
    id: "Aoede",
    label: "Aoede",
    gender: "female",
    tone: "Breezy & expressive",
    description: "Expressive intonation ideal for storytelling and prosody drills.",
    previewText: "Hi, I'm Aoede. Let's bring natural rhythm and warmth to your speaking today.",
  },
  {
    id: "Fenrir",
    label: "Fenrir",
    gender: "male",
    tone: "Energetic & bold",
    description: "Dynamic emphasis for persuasive talks and confident delivery.",
    previewText: "Hey, I'm Fenrir! Let's build strong energy and smooth flow in your voice.",
  },
] as const;

export const AI_SPEED_OPTIONS = [
  { value: 0.85, label: "Slow (0.85×)", promptHint: "at a calm, learner-friendly, slightly slower pace with clear pauses between phrases" },
  { value: 1.0, label: "Natural (1.0×)", promptHint: "at a natural, clear conversational pace" },
  { value: 1.15, label: "Brisk (1.15×)", promptHint: "at an energetic, brisk fluent pace" },
] as const;

export const AI_TOPIC_PRESETS = [
  { topic: "Job interviews: introducing yourself with confidence", category: "Business" },
  { topic: "Ordering coffee and making small talk at a local café", category: "Daily life" },
  { topic: "Handling a flight delay calmly at the airport", category: "Travel" },
  { topic: "Explaining a complex project clearly to teammates", category: "Business" },
  { topic: "How AI tools are changing everyday work habits", category: "Tech" },
  { topic: "A funny travel misunderstanding that became a great story", category: "Storytelling" },
  { topic: "My evening wind-down routine for better sleep", category: "Daily life" },
  { topic: "Recommending a favorite movie without spoiling the ending", category: "Movies/TV" },
] as const;

export const SHADOWING_DIFFICULTY_OPTIONS = [
  { value: 1, label: "Very easy" },
  { value: 2, label: "Easy" },
  { value: 3, label: "Just right" },
  { value: 4, label: "Challenging" },
  { value: 5, label: "Very hard" },
] as const;
