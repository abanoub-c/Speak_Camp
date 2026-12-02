import { z } from "zod";
import { SHADOWING_CATEGORIES } from "@/features/camps/constants";
import {
  AI_PROVIDER_MODES,
  CEFR_LEVELS,
  SHADOWING_ACCENTS,
  TTS_ENGINE_PREFERENCES,
} from "@/types/domain";
import {
  AI_VOICE_CATALOG,
  SHADOWING_WPM_MAX,
  SHADOWING_WPM_MIN,
} from "./constants";
import { extractYouTubeId } from "./lib/youtube";

const VALID_VOICE_IDS = AI_VOICE_CATALOG.map((v) => v.id) as [string, ...string[]];

export const videoIdSchema = z.string().uuid("Invalid video ID.");
export const aiClipIdSchema = z.string().uuid("Invalid AI clip ID.");

export const transcriptCueWordSchema = z.object({
  w: z.string().trim().min(1).max(80),
  start: z.number().finite().min(0),
  end: z.number().finite().min(0),
});

export const transcriptCueSchema = z
  .object({
    start: z.number().finite().min(0),
    end: z.number().finite().min(0),
    text: z.string().trim().min(1).max(600),
    words: z.array(transcriptCueWordSchema).max(200).optional(),
  })
  .refine((cue) => cue.end >= cue.start, { message: "Cue end must be >= start" });

export const lookupYouTubeSchema = z.object({
  url: z
    .string()
    .trim()
    .min(5, "Paste a YouTube URL or 11-character video ID.")
    .refine((val) => extractYouTubeId(val) !== null, {
      message: "Enter a valid YouTube link (youtube.com/watch?v=... or youtu.be/...).",
    }),
});

export const addVideoSchema = z.object({
  urlOrId: z
    .string()
    .trim()
    .min(5, "Paste a YouTube URL or video ID.")
    .refine((val) => extractYouTubeId(val) !== null, {
      message: "Enter a valid YouTube link or 11-character video ID.",
    }),
  title: z.string().trim().min(1, "Video title is required.").max(200),
  channel: z.string().trim().max(120).default(""),
  thumbnailUrl: z.string().trim().max(500).default(""),
  durationSeconds: z.number().int().min(0).max(14400).default(0),
  cefrLevel: z.enum(CEFR_LEVELS),
  category: z.enum(SHADOWING_CATEGORIES),
  accent: z.enum(SHADOWING_ACCENTS).default("US"),
  transcriptRaw: z.string().max(120000).default(""),
  transcriptCues: z.array(transcriptCueSchema).max(2500).optional(),
});

export type AddVideoInput = z.infer<typeof addVideoSchema>;

export const updateVideoTranscriptSchema = z.object({
  videoId: videoIdSchema,
  transcriptRaw: z.string().max(120000),
  durationSeconds: z.number().int().min(0).max(14400).optional(),
});

export const autosaveShadowingSchema = z.object({
  sessionId: z.string().uuid().optional().nullable(),
  campId: z.string().uuid().optional().nullable(),
  videoId: z.string().uuid().optional().nullable(),
  aiClipId: z.string().uuid().optional().nullable(),
  topic: z.string().trim().min(1).max(300),
  durationSeconds: z.number().int().min(1).max(14400),
  reps: z.number().int().min(0).max(500).default(0),
});

export type AutosaveShadowingInput = z.infer<typeof autosaveShadowingSchema>;

export const completeShadowingSessionSchema = z.object({
  sessionId: z.string().uuid().optional().nullable(),
  campId: z.string().uuid().optional().nullable(),
  videoId: z.string().uuid().optional().nullable(),
  aiClipId: z.string().uuid().optional().nullable(),
  topic: z.string().trim().min(1).max(300),
  durationSeconds: z.number().int().min(1).max(14400),
  reps: z.number().int().min(0).max(500).default(0),
  comfortScore: z.number().int().min(1).max(5).optional().nullable(),
  difficulty: z.number().int().min(1).max(5).optional().nullable(),
  notes: z.string().trim().max(2000).default(""),
});

export type CompleteShadowingSessionInput = z.infer<typeof completeShadowingSessionSchema>;

export const generateScriptSchema = z.object({
  topic: z
    .string()
    .trim()
    .min(2, "Enter a topic for your 1-minute shadowing script.")
    .max(200),
  cefrLevel: z.enum(CEFR_LEVELS).default("B1"),
  accent: z.enum(SHADOWING_ACCENTS).default("US"),
  targetWpm: z
    .number()
    .int()
    .min(SHADOWING_WPM_MIN)
    .max(SHADOWING_WPM_MAX)
    .optional(),
  provider: z.enum(AI_PROVIDER_MODES).optional(),
});

export type GenerateScriptInput = z.infer<typeof generateScriptSchema>;

export const generateTtsSchema = z.object({
  topic: z.string().trim().min(2).max(200),
  cefrLevel: z.enum(CEFR_LEVELS).default("B1"),
  accent: z.enum(SHADOWING_ACCENTS).default("US"),
  voice: z.enum(VALID_VOICE_IDS).default("Sulafat"),
  speed: z.number().min(0.5).max(1.5).default(1.0),
  targetWpm: z
    .number()
    .int()
    .min(SHADOWING_WPM_MIN)
    .max(SHADOWING_WPM_MAX)
    .optional(),
  ttsEngine: z.enum(TTS_ENGINE_PREFERENCES).default("auto"),
  script: z.string().trim().min(20, "Script must be at least 20 characters.").max(4000),
});

export type GenerateTtsInput = z.infer<typeof generateTtsSchema>;

export const voicePreviewQuerySchema = z.object({
  voice: z.enum(VALID_VOICE_IDS),
  accent: z.enum(SHADOWING_ACCENTS).default("US"),
  engine: z.enum(TTS_ENGINE_PREFERENCES).default("auto"),
});

export type VoicePreviewQueryInput = z.infer<typeof voicePreviewQuerySchema>;
