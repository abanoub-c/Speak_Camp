import { describe, expect, it } from "vitest";
import { computeFrameRms, detectPausesFromFrames, detectPausesFromPcm } from "./vad";

const SAMPLE_RATE = 16000;

/**
 * Generates a mono PCM buffer composed of segments of either quiet noise or speech-like sine wave.
 */
function buildSyntheticSignal(
  segments: ReadonlyArray<{ durationSec: number; amplitude: number; freqHz?: number }>,
  noiseFloorAmp = 0.002,
): Float32Array {
  const totalSamples = Math.round(
    segments.reduce((sum, seg) => sum + seg.durationSec, 0) * SAMPLE_RATE,
  );
  const buffer = new Float32Array(totalSamples);
  let cursor = 0;

  for (const seg of segments) {
    const len = Math.round(seg.durationSec * SAMPLE_RATE);
    const freq = seg.freqHz ?? 220;
    for (let i = 0; i < len && cursor < totalSamples; i++, cursor++) {
      // Deterministic tiny hum for background noise + speech tone when amplitude > 0
      const noise = noiseFloorAmp * Math.sin((2 * Math.PI * 60 * cursor) / SAMPLE_RATE);
      const tone =
        seg.amplitude > 0
          ? seg.amplitude * Math.sin((2 * Math.PI * freq * cursor) / SAMPLE_RATE)
          : 0;
      buffer[cursor] = noise + tone;
    }
  }

  return buffer;
}

describe("lib/audio/vad", () => {
  it("computes 20 ms RMS frames accurately", () => {
    // 1 second of constant 0.5 amplitude → 50 frames each with RMS 0.5
    const pcm = new Float32Array(SAMPLE_RATE).fill(0.5);
    const frames = computeFrameRms(pcm, SAMPLE_RATE, 20);
    expect(frames).toHaveLength(50);
    expect(frames[0]).toBeCloseTo(0.5, 4);
    expect(frames[49]).toBeCloseTo(0.5, 4);
  });

  it("trims leading and trailing silence and detects internal pauses >= 250 ms", () => {
    // 0.6s leading silence + 1.0s speech + 0.5s pause + 1.0s speech + 1.2s long pause + 0.8s speech + 0.7s trailing silence
    const signal = buildSyntheticSignal([
      { durationSec: 0.6, amplitude: 0 },
      { durationSec: 1.0, amplitude: 0.25 },
      { durationSec: 0.5, amplitude: 0 },
      { durationSec: 1.0, amplitude: 0.22 },
      { durationSec: 1.2, amplitude: 0 },
      { durationSec: 0.8, amplitude: 0.24 },
      { durationSec: 0.7, amplitude: 0 },
    ]);

    const result = detectPausesFromPcm(signal, SAMPLE_RATE);

    expect(result.pauses).toHaveLength(2);
    expect(result.pauses[0]!.start).toBeCloseTo(1.6, 1);
    expect(result.pauses[0]!.end).toBeCloseTo(2.1, 1);
    expect(result.pauses[1]!.start).toBeCloseTo(3.1, 1);
    expect(result.pauses[1]!.end).toBeCloseTo(4.3, 1);

    expect(result.leadingSilenceSec).toBeCloseTo(0.6, 1);
    expect(result.trailingSilenceSec).toBeCloseTo(0.7, 1);
    expect(result.trimmedDurationSec).toBeCloseTo(4.5, 1);
    expect(result.speakingTimeSec).toBeCloseTo(2.8, 1);
  });

  it("ignores brief internal dips shorter than 250 ms", () => {
    const signal = buildSyntheticSignal([
      { durationSec: 0.5, amplitude: 0 },
      { durationSec: 1.0, amplitude: 0.2 },
      { durationSec: 0.14, amplitude: 0 }, // 140 ms < 250 ms → should be ignored
      { durationSec: 1.0, amplitude: 0.2 },
      { durationSec: 0.5, amplitude: 0 },
    ]);

    const result = detectPausesFromPcm(signal, SAMPLE_RATE);
    expect(result.pauses).toHaveLength(0);
    expect(result.trimmedDurationSec).toBeCloseTo(2.14, 1);
  });

  it("handles immediate speech at t=0 without inflating the noise threshold", () => {
    const signal = buildSyntheticSignal([
      { durationSec: 1.0, amplitude: 0.25 },
      { durationSec: 0.8, amplitude: 0 },
      { durationSec: 1.0, amplitude: 0.25 },
    ]);

    const result = detectPausesFromPcm(signal, SAMPLE_RATE);
    expect(result.pauses).toHaveLength(1);
    expect(result.pauses[0]!.start).toBeCloseTo(1.0, 1);
    expect(result.pauses[0]!.end).toBeCloseTo(1.8, 1);
    expect(result.leadingSilenceSec).toBeCloseTo(0, 1);
    expect(result.trailingSilenceSec).toBeCloseTo(0, 1);
  });

  it("adapts to a louder ambient room noise floor", () => {
    const signal = buildSyntheticSignal(
      [
        { durationSec: 0.6, amplitude: 0 },
        { durationSec: 1.0, amplitude: 0.35 },
        { durationSec: 0.6, amplitude: 0 },
        { durationSec: 1.0, amplitude: 0.35 },
      ],
      0.025, // elevated background fan noise
    );

    const result = detectPausesFromPcm(signal, SAMPLE_RATE);
    expect(result.pauses).toHaveLength(1);
    expect(result.pauses[0]!.end - result.pauses[0]!.start).toBeCloseTo(0.6, 1);
  });

  it("returns zero speaking time for a completely silent recording", () => {
    const silent = new Float32Array(SAMPLE_RATE * 2);
    const result = detectPausesFromPcm(silent, SAMPLE_RATE);

    expect(result.pauses).toEqual([]);
    expect(result.trimmedDurationSec).toBe(0);
    expect(result.speakingTimeSec).toBe(0);
    expect(result.leadingSilenceSec).toBeCloseTo(2.0, 2);
  });

  it("works directly from precomputed RMS frames (fallback path)", () => {
    // 50 frames/sec: 25 silent, 50 speech, 20 silent (400 ms), 50 speech, 25 silent
    const frames = [
      ...Array<number>(25).fill(0.002),
      ...Array<number>(50).fill(0.18),
      ...Array<number>(20).fill(0.002),
      ...Array<number>(50).fill(0.18),
      ...Array<number>(25).fill(0.002),
    ];

    const result = detectPausesFromFrames(frames, { frameMs: 20 });
    expect(result.pauses).toHaveLength(1);
    expect(result.pauses[0]!.start).toBeCloseTo(1.5, 2);
    expect(result.pauses[0]!.end).toBeCloseTo(1.9, 2);
  });
});
