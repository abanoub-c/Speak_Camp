import { describe, expect, it } from "vitest";
import { AI_VOICE_CATALOG } from "@/features/shadowing/constants";
import {
  computeDeepgramAura2Speed,
  resolveDeepgramAura2Voice,
  resolveTtsEngineChain,
  splitTextForTtsChunks,
} from "./tts";

describe("Deepgram Aura-2 & Gemini TTS helpers", () => {
  it("maps all 10 SpeakCamp personas with accurate gender and US/UK/AU regional accents", () => {
    expect(AI_VOICE_CATALOG).toHaveLength(10);

    // American English distinct natural voices
    expect(resolveDeepgramAura2Voice("Sulafat", "US")).toBe("aura-2-helena-en");
    expect(resolveDeepgramAura2Voice("Iapetus", "US")).toBe("aura-2-odysseus-en");
    expect(resolveDeepgramAura2Voice("Kore", "US")).toBe("aura-2-thalia-en");
    expect(resolveDeepgramAura2Voice("Puck", "US")).toBe("aura-2-apollo-en");
    expect(resolveDeepgramAura2Voice("Erinome", "US")).toBe("aura-2-athena-en");
    expect(resolveDeepgramAura2Voice("Rasalgethi", "US")).toBe("aura-2-orion-en");
    expect(resolveDeepgramAura2Voice("Zephyr", "US")).toBe("aura-2-andromeda-en");
    expect(resolveDeepgramAura2Voice("Charon", "US")).toBe("aura-2-arcas-en");
    expect(resolveDeepgramAura2Voice("Aoede", "US")).toBe("aura-2-luna-en");
    expect(resolveDeepgramAura2Voice("Fenrir", "US")).toBe("aura-2-jupiter-en");

    // British English gender-matched
    expect(resolveDeepgramAura2Voice("Kore", "UK")).toBe("aura-2-pandora-en");
    expect(resolveDeepgramAura2Voice("Sulafat", "UK")).toBe("aura-2-pandora-en");
    expect(resolveDeepgramAura2Voice("Charon", "UK")).toBe("aura-2-draco-en");
    expect(resolveDeepgramAura2Voice("Iapetus", "UK")).toBe("aura-2-draco-en");

    // Australian English gender-matched
    expect(resolveDeepgramAura2Voice("Kore", "AU")).toBe("aura-2-theia-en");
    expect(resolveDeepgramAura2Voice("Sulafat", "AU")).toBe("aura-2-theia-en");
    expect(resolveDeepgramAura2Voice("Puck", "AU")).toBe("aura-2-hyperion-en");
    expect(resolveDeepgramAura2Voice("Iapetus", "AU")).toBe("aura-2-hyperion-en");
  });

  it("calibrates Deepgram Aura-2 native speed to hit target WPM (~60s clips)", () => {
    // B1 125 WPM -> 125 / 165 ≈ 0.76 so 125 words take ~60s instead of 42s
    expect(computeDeepgramAura2Speed(125)).toBe(0.76);
    expect(computeDeepgramAura2Speed(165)).toBe(1.0);
    // Clamped safely within Aura-2 supported bounds [0.72, 1.35]
    expect(computeDeepgramAura2Speed(85)).toBe(0.72);
    expect(computeDeepgramAura2Speed(260)).toBe(1.35);
    expect(computeDeepgramAura2Speed(undefined, 1.0)).toBe(1.0);
  });

  it("resolves TTS engine failover chains cleanly for auto, gemini, and deepgram preferences", () => {
    const both = { deepgram: true, gemini: true };
    expect(resolveTtsEngineChain(both, { accent: "US", targetWpm: 125, preferredEngine: "auto" })).toEqual([
      "deepgram",
      "gemini",
    ]);
    // Slow learner pace (< 115 WPM) automatically prefers Gemini Studio Natural in auto mode
    expect(resolveTtsEngineChain(both, { accent: "US", targetWpm: 95, preferredEngine: "auto" })).toEqual([
      "gemini",
      "deepgram",
    ]);
    expect(resolveTtsEngineChain(both, { accent: "US", targetWpm: 140, preferredEngine: "gemini" })).toEqual([
      "gemini",
      "deepgram",
    ]);
    expect(resolveTtsEngineChain(both, { accent: "IN", targetWpm: 125, preferredEngine: "deepgram" })).toEqual([
      "deepgram",
      "gemini",
    ]);
  });

  it("splits long scripts cleanly on sentence boundaries under the 2,000-char REST ceiling", () => {
    const short = "Hello world. This fits easily.";
    expect(splitTextForTtsChunks(short, 100)).toEqual([short]);

    const s1 = "First sentence is moderately long and clear.";
    const s2 = "Second sentence continues the shadowing story smoothly.";
    const s3 = "Third sentence wraps up the thought cleanly.";
    const chunks = splitTextForTtsChunks(`${s1} ${s2} ${s3}`, 65);
    expect(chunks).toEqual([s1, s2, s3]);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(65);
    }
  });
});
