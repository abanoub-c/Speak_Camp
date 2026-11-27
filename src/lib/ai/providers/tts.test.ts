import { describe, expect, it } from "vitest";
import { resolveDeepgramAura2Voice, splitTextForTtsChunks } from "./tts";

describe("Deepgram Aura-2 TTS helpers", () => {
  it("maps SpeakCamp personas and accents to verified Aura-2 English voice IDs", () => {
    expect(resolveDeepgramAura2Voice("Kore", "US")).toBe("aura-2-thalia-en");
    expect(resolveDeepgramAura2Voice("Puck", "US")).toBe("aura-2-apollo-en");
    expect(resolveDeepgramAura2Voice("Zephyr", "US")).toBe("aura-2-andromeda-en");
    expect(resolveDeepgramAura2Voice("Charon", "UK")).toBe("aura-2-draco-en");
    expect(resolveDeepgramAura2Voice("Kore", "UK")).toBe("aura-2-pandora-en");
    expect(resolveDeepgramAura2Voice("Kore", "AU")).toBe("aura-2-hyperion-en");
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
