import { describe, expect, it } from "vitest";
import {
  calibrateWavPaceToTargetWpm,
  detectInteriorSilentGaps,
  expandNaturalPausesInPcm,
  timeStretchPcmWsola,
} from "./pace";
import { isWavBuffer, wrapPcmAsWav } from "./wav";

/**
 * Generates a realistic synthetic 24 kHz mono speech-like test signal:
 * alternating voiced harmonic bursts (150 Hz fundamental + harmonics) separated
 * by natural 300ms silent breath pauses.
 */
function buildSyntheticSpeechSignal(
  sampleRate: number,
  sentenceCount: number,
  sentenceSec: number,
  pauseSec: number,
): Float32Array {
  const sentenceSamples = Math.round(sentenceSec * sampleRate);
  const pauseSamples = Math.round(pauseSec * sampleRate);
  const totalSamples = sentenceCount * sentenceSamples + (sentenceCount - 1) * pauseSamples;
  const out = new Float32Array(totalSamples);

  let cursor = 0;
  for (let s = 0; s < sentenceCount; s++) {
    for (let i = 0; i < sentenceSamples; i++) {
      const t = i / sampleRate;
      // Smooth envelope at edges + 150 Hz voice-like harmonic tone
      const env = Math.min(1, i / 400, (sentenceSamples - i) / 400);
      out[cursor + i] =
        env * (0.4 * Math.sin(2 * Math.PI * 150 * t) + 0.2 * Math.sin(2 * Math.PI * 300 * t));
    }
    cursor += sentenceSamples;
    if (s < sentenceCount - 1) {
      cursor += pauseSamples; // already 0
    }
  }

  return out;
}

function floatToWav(samples: Float32Array, sampleRate: number): Buffer {
  const pcm = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i]!)) * 32767), i * 2);
  }
  return wrapPcmAsWav(pcm, { sampleRate, channels: 1, bitsPerSample: 16 });
}

describe("WAV pace calibrator (pause expansion + pitch-preserving WSOLA)", () => {
  const SR = 24000;

  it("detects interior silent gaps between spoken sentences accurately", () => {
    const signal = buildSyntheticSpeechSignal(SR, 5, 1.0, 0.35);
    const gaps = detectInteriorSilentGaps(signal, SR);
    expect(gaps).toHaveLength(4);
    for (const gap of gaps) {
      expect(gap.durationSec).toBeGreaterThanOrEqual(0.28);
      expect(gap.durationSec).toBeLessThanOrEqual(0.42);
    }
  });

  it("expands interior pauses cleanly without exceeding natural per-gap limits", () => {
    const signal = buildSyntheticSpeechSignal(SR, 6, 1.0, 0.3);
    const expanded = expandNaturalPausesInPcm(signal, SR, 2.5);
    expect(expanded.addedSeconds).toBeGreaterThan(2.0);
    expect(expanded.addedSeconds).toBeLessThanOrEqual(2.6);
    expect(expanded.samples.length).toBeGreaterThan(signal.length);
  });

  it("stretches duration via pitch-preserving WSOLA while maintaining target length", () => {
    const signal = buildSyntheticSpeechSignal(SR, 3, 1.0, 0.25); // 3.5s
    const stretched = timeStretchPcmWsola(signal, SR, 1.3);
    const actualRatio = stretched.length / signal.length;
    expect(actualRatio).toBeGreaterThan(1.24);
    expect(actualRatio).toBeLessThan(1.36);

    // Ensure no NaN/clipping distortion
    let peak = 0;
    for (let i = 0; i < stretched.length; i++) {
      expect(Number.isFinite(stretched[i])).toBe(true);
      peak = Math.max(peak, Math.abs(stretched[i]!));
    }
    expect(peak).toBeGreaterThan(0.2);
    expect(peak).toBeLessThanOrEqual(1.05);
  });

  it("calibrates a fast 32s (181 WPM) A2 clip down to ~105 WPM (~55s)", () => {
    // Reproduces the exact user-reported scenario: 98 words spoken in ~32.5s (181 WPM) at target 105 WPM
    // 9 sentences × 3.3s + 8 pauses × 0.35s = 32.5s
    const fastSignal = buildSyntheticSpeechSignal(SR, 9, 3.3, 0.35);
    const fastWav = floatToWav(fastSignal, SR);

    const calibrated = calibrateWavPaceToTargetWpm(fastWav, {
      wordCount: 98,
      targetWpm: 105,
    });

    expect(calibrated.calibrated).toBe(true);
    expect(isWavBuffer(calibrated.buffer)).toBe(true);
    expect(calibrated.pauseSecondsAdded).toBeGreaterThan(3.0);
    // Target duration is (98/105)*60 = 56s -> actual must land right around 53-58s (~101-111 WPM)
    expect(calibrated.durationSeconds).toBeGreaterThan(52);
    expect(calibrated.durationSeconds).toBeLessThan(59);
    const measuredWpm = Math.round((98 / calibrated.durationSeconds) * 60);
    expect(measuredWpm).toBeGreaterThanOrEqual(100);
    expect(measuredWpm).toBeLessThanOrEqual(112);
  });

  it("leaves audio untouched when actual WPM is already within ±6% of target", () => {
    // 105 words in 59.5s = 105.9 WPM (within ±6% of 105)
    const goodSignal = buildSyntheticSpeechSignal(SR, 10, 5.5, 0.5); // 59.5s
    const goodWav = floatToWav(goodSignal, SR);

    const result = calibrateWavPaceToTargetWpm(goodWav, {
      wordCount: 105,
      targetWpm: 105,
    });

    expect(result.calibrated).toBe(false);
    expect(result.buffer).toBe(goodWav);
  });
});
