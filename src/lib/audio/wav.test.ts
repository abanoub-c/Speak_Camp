import { describe, expect, it } from "vitest";
import {
  calculatePcmDurationSeconds,
  ensureWavAudio,
  inspectWavHeader,
  isWavBuffer,
  parsePcmSampleRate,
  wrapPcmAsWav,
} from "./wav";

describe("wav audio helpers", () => {
  it("parses sample rate from Gemini PCM mime types and falls back to 24000", () => {
    expect(parsePcmSampleRate("audio/L16;codec=pcm;rate=24000")).toBe(24000);
    expect(parsePcmSampleRate("audio/pcm;rate=16000")).toBe(16000);
    expect(parsePcmSampleRate("audio/wav")).toBe(24000);
    expect(parsePcmSampleRate(undefined)).toBe(24000);
  });

  it("wraps raw 24kHz mono 16-bit PCM into a valid RIFF/WAVE header", () => {
    // 1 second of 24kHz 16-bit mono PCM = 48,000 bytes
    const pcm = Buffer.alloc(48000, 0);
    const wav = wrapPcmAsWav(pcm, { sampleRate: 24000, channels: 1, bitsPerSample: 16 });

    expect(wav.byteLength).toBe(48044);
    expect(isWavBuffer(wav)).toBe(true);
    expect(wav.readUInt32LE(24)).toBe(24000);
    expect(wav.readUInt32LE(40)).toBe(48000);

    const info = inspectWavHeader(wav);
    expect(info.sampleRate).toBe(24000);
    expect(info.durationSeconds).toBe(1);
  });

  it("normalizes both raw PCM and already-wrapped WAV buffers idempotently", () => {
    const pcm = Buffer.alloc(24000 * 2 * 3, 1); // 3 seconds
    const first = ensureWavAudio(pcm, "audio/L16;codec=pcm;rate=24000");
    expect(first.mimeType).toBe("audio/wav");
    expect(first.durationSeconds).toBe(3);
    expect(isWavBuffer(first.buffer)).toBe(true);

    // Passing an existing WAV returns it without double-wrapping headers.
    const second = ensureWavAudio(first.buffer, "audio/wav");
    expect(second.buffer.byteLength).toBe(first.buffer.byteLength);
    expect(second.durationSeconds).toBe(3);
  });

  it("handles zero-length PCM safely", () => {
    expect(calculatePcmDurationSeconds(0)).toBe(0);
  });
});
