import { describe, expect, it } from "vitest";
import { AI_VOICE_CATALOG } from "./constants";
import {
  addVideoSchema,
  autosaveShadowingSchema,
  generateScriptSchema,
  generateTtsSchema,
  voicePreviewQuerySchema,
} from "./schemas";

describe("shadowing Zod schemas", () => {
  it("validates a proper YouTube video addition payload", () => {
    const parsed = addVideoSchema.safeParse({
      urlOrId: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      title: "Everyday English Coffee Shop Dialogue",
      channel: "Speak Practice",
      durationSeconds: 180,
      cefrLevel: "B1",
      category: "Daily life",
      accent: "US",
      transcriptRaw: "[00:00] Hi, could I get an oat latte please?",
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects non-YouTube URLs in addVideoSchema", () => {
    const parsed = addVideoSchema.safeParse({
      urlOrId: "https://vimeo.com/12345",
      title: "Invalid source",
      cefrLevel: "A2",
      category: "Travel",
    });
    expect(parsed.success).toBe(false);
  });

  it("validates AI script and TTS payloads", () => {
    expect(
      generateScriptSchema.safeParse({
        topic: "Job interviews",
        cefrLevel: "B1",
        accent: "UK",
        targetWpm: 125,
      }).success,
    ).toBe(true);

    expect(
      generateScriptSchema.safeParse({
        topic: "Job interviews",
        cefrLevel: "B1",
        accent: "UK",
        targetWpm: 40,
      }).success,
    ).toBe(false);

    expect(
      generateTtsSchema.safeParse({
        topic: "Job interviews",
        cefrLevel: "B1",
        accent: "UK",
        voice: "Sulafat",
        speed: 1.0,
        targetWpm: 125,
        ttsEngine: "gemini",
        script: "Good morning! Thanks so much for inviting me to interview today.",
      }).success,
    ).toBe(true);

    expect(
      autosaveShadowingSchema.safeParse({
        topic: "Job interviews",
        durationSeconds: 45,
        reps: 2,
      }).success,
    ).toBe(true);
  });

  it("validates voice preview query params and defines a preview phrase for every voice", () => {
    for (const voice of AI_VOICE_CATALOG) {
      expect(voice.previewText.trim().length).toBeGreaterThan(10);
      const parsed = voicePreviewQuerySchema.safeParse({
        voice: voice.id,
        accent: "UK",
      });
      expect(parsed.success).toBe(true);
    }

    const defaultAccent = voicePreviewQuerySchema.safeParse({ voice: "Kore" });
    expect(defaultAccent.success).toBe(true);
    if (defaultAccent.success) {
      expect(defaultAccent.data.accent).toBe("US");
    }

    expect(
      voicePreviewQuerySchema.safeParse({ voice: "UnknownVoice", accent: "US" }).success,
    ).toBe(false);
  });
});
