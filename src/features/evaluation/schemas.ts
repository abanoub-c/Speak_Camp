import { z } from "zod";
import { AI_PROVIDER_MODES, SESSION_EXERCISE_TYPES } from "@/types/domain";

export const MAX_RECORDING_BYTES = 25 * 1024 * 1024; // 25 MB (Architecture §7)

export const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/ogg",
  "audio/wav",
  "audio/x-m4a",
]);

export const pauseSegmentSchema = z
  .object({
    start: z.number().finite().min(0),
    end: z.number().finite().min(0),
  })
  .refine((p) => p.end >= p.start, { message: "Pause end must be >= start" });

export const uploadMetadataSchema = z.object({
  sessionId: z.string().uuid().optional().nullable(),
  campId: z.string().uuid().optional().nullable(),
  categoryId: z.string().uuid().optional().nullable(),
  videoId: z.string().uuid().optional().nullable(),
  aiClipId: z.string().uuid().optional().nullable(),
  retestOfSessionId: z.string().uuid().optional().nullable(),
  pattern: z.array(z.number().min(0.5).max(15)).min(1).max(6).optional().nullable(),
  exerciseType: z.enum(SESSION_EXERCISE_TYPES).default("free_talk"),
  topic: z.string().trim().max(300).default(""),
  roundIndex: z.number().int().min(0).max(20).default(0),
  targetSeconds: z.number().int().min(5).max(7200).optional().nullable(),
  durationSeconds: z.number().finite().min(0.1).max(7200),
  trimmedDurationSeconds: z.number().finite().min(0).max(7200).optional(),
  pauses: z.array(pauseSegmentSchema).max(2000).default([]),
});

export type UploadMetadataInput = z.infer<typeof uploadMetadataSchema>;

export const analyzeRequestSchema = z.object({
  provider: z.enum(AI_PROVIDER_MODES).optional(),
});

export const sessionIdSchema = z.string().uuid("Invalid session ID.");
export const recordingIdSchema = z.string().uuid("Invalid recording ID.");

export const updateComfortSchema = z.object({
  sessionId: sessionIdSchema,
  comfortScore: z.number().int().min(1).max(5),
});

export const updateNotesSchema = z.object({
  sessionId: sessionIdSchema,
  notes: z.string().trim().max(2000),
});
