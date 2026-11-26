// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { getGeminiClient, normalizeGeminiError } from "./gemini";
import { AiConfigError, AiQuotaError, GEMINI_MODELS } from "./models";

describe("gemini client & TTS v1beta wiring", () => {
  const originalKey = process.env.GEMINI_API_KEY;

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalKey;
    }
    vi.restoreAllMocks();
  });

  it("throws AiConfigError when GEMINI_API_KEY is missing", () => {
    delete process.env.GEMINI_API_KEY;
    expect(() => getGeminiClient()).toThrow(AiConfigError);
  });

  it("sends Gemini TTS speechConfig requests to the v1beta endpoint instead of v1", async () => {
    process.env.GEMINI_API_KEY = "test-gemini-key";
    let capturedUrl = "";
    let capturedBody = "";

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      capturedUrl =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      capturedBody = typeof init?.body === "string" ? init.body : "";

      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    inlineData: {
                      mimeType: "audio/L16;rate=24000",
                      data: Buffer.alloc(4800).toString("base64"),
                    },
                  },
                ],
              },
            },
          ],
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    });

    const ai = getGeminiClient();
    const res = await ai.models.generateContent({
      model: GEMINI_MODELS.tts,
      contents: "Read aloud naturally: Hello from SpeakCamp.",
      config: {
        httpOptions: { apiVersion: "v1beta" },
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: "Kore",
            },
          },
        },
      },
    });

    expect(capturedUrl).toContain(`/v1beta/models/${GEMINI_MODELS.tts}:generateContent`);
    expect(capturedUrl).not.toContain(`/v1/models/${GEMINI_MODELS.tts}:generateContent`);

    const parsedBody = JSON.parse(capturedBody) as {
      generationConfig?: {
        responseModalities?: string[];
        speechConfig?: {
          voiceConfig?: { prebuiltVoiceConfig?: { voiceName?: string } };
        };
      };
    };
    expect(parsedBody.generationConfig?.responseModalities).toEqual(["AUDIO"]);
    expect(parsedBody.generationConfig?.speechConfig?.voiceConfig?.prebuiltVoiceConfig?.voiceName).toBe(
      "Kore",
    );
    expect(res.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data).toBeTruthy();
  });

  it("unwraps raw JSON error payloads from @google/genai into clean readable messages", () => {
    const rawJsonErr = new Error(
      '{"error":{"code":400,"message":"Invalid JSON payload received.","status":"INVALID_ARGUMENT"}}',
    );
    const normalized = normalizeGeminiError(rawJsonErr);
    expect(normalized.message).toBe("Invalid JSON payload received.");

    const quotaJsonErr = new Error(
      '{"error":{"code":429,"message":"Resource has been exhausted (e.g. check quota).","status":"RESOURCE_EXHAUSTED"}}',
    );
    const normalizedQuota = normalizeGeminiError(quotaJsonErr);
    expect(normalizedQuota).toBeInstanceOf(AiQuotaError);
    expect(normalizedQuota.message).toBe("Resource has been exhausted (e.g. check quota).");
  });
});
