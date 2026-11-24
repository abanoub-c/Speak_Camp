import type { PauseSegment } from "@/types/domain";

export const DEFAULT_VAD_FRAME_MS = 20;
export const DEFAULT_MIN_PAUSE_MS = 250;
export const DEFAULT_NOISE_WINDOW_MS = 500;
export const DEFAULT_NOISE_MARGIN = 2.2;
export const DEFAULT_MIN_THRESHOLD = 0.008;

export interface VadOptions {
  /** Frame size in milliseconds (default 20 ms per 04_METRICS.md §1). */
  frameMs?: number;
  /** Minimum silence duration to count as an internal pause (default 250 ms). */
  minPauseMs?: number;
  /** Window at the start of the clip used to estimate room noise floor (default 500 ms). */
  noiseWindowMs?: number;
  /** Multiplier applied above median noise floor. */
  noiseMargin?: number;
  /** Minimum RMS amplitude floor to separate silence from speech. */
  minThreshold?: number;
  /** Optional explicit amplitude threshold overriding adaptive estimation. */
  threshold?: number;
  /** Optional explicit total duration (seconds) if known from recorder metadata. */
  totalDurationSec?: number;
}

export interface VadResult {
  /** Internal pauses >= minPauseMs (seconds from start of recording). Leading & trailing silence excluded. */
  pauses: PauseSegment[];
  /** Total raw duration of the audio (seconds). */
  totalDurationSec: number;
  /** Leading silence before first detected speech (seconds). */
  leadingSilenceSec: number;
  /** Trailing silence after last detected speech (seconds). */
  trailingSilenceSec: number;
  /** Duration between first speech onset and final speech offset (seconds). */
  trimmedDurationSec: number;
  /** Active speaking duration excluding leading/trailing silence and internal pauses (seconds). */
  speakingTimeSec: number;
  /** Estimated ambient RMS noise floor. */
  noiseFloor: number;
  /** Effective RMS threshold used to separate speech from silence. */
  threshold: number;
}

function roundTo3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const clamped = Math.max(0, Math.min(1, p));
  const idx = (sorted.length - 1) * clamped;
  const lower = Math.floor(idx);
  const upper = Math.ceil(idx);
  if (lower === upper) return sorted[lower] ?? 0;
  const weight = idx - lower;
  return (sorted[lower] ?? 0) * (1 - weight) + (sorted[upper] ?? 0) * weight;
}

/**
 * Computes Root-Mean-Square (RMS) energy for each contiguous `frameMs` window.
 */
export function computeFrameRms(
  samples: Float32Array,
  sampleRate: number,
  frameMs = DEFAULT_VAD_FRAME_MS,
): number[] {
  if (samples.length === 0 || sampleRate <= 0 || frameMs <= 0) {
    return [];
  }

  const samplesPerFrame = Math.max(1, Math.round((sampleRate * frameMs) / 1000));
  const frameCount = Math.ceil(samples.length / samplesPerFrame);
  const rmsValues: number[] = new Array<number>(frameCount);

  for (let frameIdx = 0; frameIdx < frameCount; frameIdx++) {
    const start = frameIdx * samplesPerFrame;
    const end = Math.min(samples.length, start + samplesPerFrame);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const sample = samples[i] ?? 0;
      sumSq += sample * sample;
    }
    const len = end - start;
    rmsValues[frameIdx] = len > 0 ? Math.sqrt(sumSq / len) : 0;
  }

  return rmsValues;
}

/**
 * Adaptive noise floor estimation per `docs/04_METRICS.md §1`:
 * takes the median of the first 500 ms (safely guarded against immediate speech onset
 * by comparing with the 15th percentile across the full clip) and adds a margin.
 */
export function estimateNoiseFloor(
  frameRms: readonly number[],
  options: Pick<VadOptions, "frameMs" | "noiseWindowMs" | "noiseMargin" | "minThreshold"> = {},
): { noiseFloor: number; threshold: number } {
  const frameMs = options.frameMs ?? DEFAULT_VAD_FRAME_MS;
  const noiseWindowMs = options.noiseWindowMs ?? DEFAULT_NOISE_WINDOW_MS;
  const noiseMargin = options.noiseMargin ?? DEFAULT_NOISE_MARGIN;
  const minThreshold = options.minThreshold ?? DEFAULT_MIN_THRESHOLD;

  if (frameRms.length === 0) {
    return { noiseFloor: 0, threshold: minThreshold };
  }

  const initialFramesCount = Math.max(1, Math.round(noiseWindowMs / frameMs));
  const initialSlice = frameRms.slice(0, Math.min(frameRms.length, initialFramesCount));
  const initialMedian = percentile(initialSlice, 0.5);
  const globalLow = percentile(frameRms, 0.15);
  const globalPeak = percentile(frameRms, 0.95);

  // If the user started speaking immediately in the first 500 ms, `initialMedian`
  // could reflect speech rather than room noise. Anchor with the lower of the two.
  const noiseFloor = Math.min(initialMedian, Math.max(globalLow, initialMedian * 0.5));
  const adaptive = noiseFloor * noiseMargin + minThreshold * 0.5;

  // Never let threshold exceed 55% of speech peaks when clear speech exists.
  const peakGuard = globalPeak > minThreshold ? Math.max(minThreshold, globalPeak * 0.55) : adaptive;
  const threshold = Math.max(minThreshold, Math.min(adaptive, peakGuard));

  return {
    noiseFloor: roundTo3(noiseFloor),
    threshold: roundTo3(threshold),
  };
}

/**
 * Detects internal pauses (>= minPauseMs) from precomputed per-frame RMS energies,
 * trimming leading and trailing silence.
 */
export function detectPausesFromFrames(
  frameRms: readonly number[],
  options: VadOptions = {},
): VadResult {
  const frameMs = options.frameMs ?? DEFAULT_VAD_FRAME_MS;
  const minPauseMs = options.minPauseMs ?? DEFAULT_MIN_PAUSE_MS;
  const frameSec = frameMs / 1000;
  const rawDurationSec = options.totalDurationSec ?? frameRms.length * frameSec;

  if (frameRms.length === 0 || rawDurationSec <= 0) {
    return {
      pauses: [],
      totalDurationSec: Math.max(0, roundTo3(rawDurationSec)),
      leadingSilenceSec: 0,
      trailingSilenceSec: 0,
      trimmedDurationSec: 0,
      speakingTimeSec: 0,
      noiseFloor: 0,
      threshold: options.threshold ?? options.minThreshold ?? DEFAULT_MIN_THRESHOLD,
    };
  }

  const estimated = estimateNoiseFloor(frameRms, options);
  const threshold = options.threshold ?? estimated.threshold;
  const minPauseFrames = Math.max(1, Math.ceil(minPauseMs / frameMs));

  // Classify each frame as speech (true) or silence (false).
  // Use a brief 1-frame bridge (20 ms) to avoid splitting speech on single-frame consonant dips.
  const isSpeech: boolean[] = frameRms.map((v) => v >= threshold);
  for (let i = 1; i < isSpeech.length - 1; i++) {
    if (!isSpeech[i] && isSpeech[i - 1] && isSpeech[i + 1]) {
      isSpeech[i] = true;
    }
  }

  const firstSpeechIdx = isSpeech.findIndex(Boolean);
  let lastSpeechIdx = -1;
  for (let i = isSpeech.length - 1; i >= 0; i--) {
    if (isSpeech[i]) {
      lastSpeechIdx = i;
      break;
    }
  }

  // Entire clip is silent.
  if (firstSpeechIdx === -1 || lastSpeechIdx === -1) {
    return {
      pauses: [],
      totalDurationSec: roundTo3(rawDurationSec),
      leadingSilenceSec: roundTo3(rawDurationSec),
      trailingSilenceSec: 0,
      trimmedDurationSec: 0,
      speakingTimeSec: 0,
      noiseFloor: estimated.noiseFloor,
      threshold: roundTo3(threshold),
    };
  }

  const pauses: PauseSegment[] = [];
  let silenceRunStart: number | null = null;

  for (let i = firstSpeechIdx; i <= lastSpeechIdx; i++) {
    if (!isSpeech[i]) {
      if (silenceRunStart === null) {
        silenceRunStart = i;
      }
    } else if (silenceRunStart !== null) {
      const runFrames = i - silenceRunStart;
      if (runFrames >= minPauseFrames) {
        pauses.push({
          start: roundTo3(silenceRunStart * frameSec),
          end: roundTo3(i * frameSec),
        });
      }
      silenceRunStart = null;
    }
  }

  const speechStartSec = firstSpeechIdx * frameSec;
  const speechEndSec = Math.min(rawDurationSec, (lastSpeechIdx + 1) * frameSec);
  const leadingSilenceSec = Math.max(0, speechStartSec);
  const trailingSilenceSec = Math.max(0, rawDurationSec - speechEndSec);
  const trimmedDurationSec = Math.max(0, speechEndSec - speechStartSec);
  const totalPauseSec = pauses.reduce((sum, p) => sum + Math.max(0, p.end - p.start), 0);
  const speakingTimeSec = Math.max(0, trimmedDurationSec - totalPauseSec);

  return {
    pauses,
    totalDurationSec: roundTo3(rawDurationSec),
    leadingSilenceSec: roundTo3(leadingSilenceSec),
    trailingSilenceSec: roundTo3(trailingSilenceSec),
    trimmedDurationSec: roundTo3(trimmedDurationSec),
    speakingTimeSec: roundTo3(speakingTimeSec),
    noiseFloor: estimated.noiseFloor,
    threshold: roundTo3(threshold),
  };
}

/**
 * Runs 20 ms RMS VAD directly on mono PCM samples (`Float32Array`).
 */
export function detectPausesFromPcm(
  samples: Float32Array,
  sampleRate: number,
  options: VadOptions = {},
): VadResult {
  const frameMs = options.frameMs ?? DEFAULT_VAD_FRAME_MS;
  const frameRms = computeFrameRms(samples, sampleRate, frameMs);
  const totalDurationSec =
    options.totalDurationSec ?? (sampleRate > 0 ? samples.length / sampleRate : 0);

  return detectPausesFromFrames(frameRms, {
    ...options,
    frameMs,
    totalDurationSec,
  });
}

/**
 * Browser helper: decodes a recorded audio Blob via Web Audio API and runs VAD.
 * If decoding fails (e.g., certain mobile Safari codecs), falls back cleanly to
 * live RMS frames collected during recording.
 */
export async function analyzeAudioBlobWithVad(
  blob: Blob,
  fallbackFrameRms: readonly number[] = [],
  fallbackDurationSec = 0,
  options: VadOptions = {},
): Promise<VadResult> {
  if (typeof window !== "undefined") {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    if (AudioCtx) {
      let ctx: AudioContext | null = null;
      try {
        ctx = new AudioCtx();
        const arrayBuffer = await blob.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
        const channelData = decoded.getChannelData(0);
        return detectPausesFromPcm(channelData, decoded.sampleRate, {
          ...options,
          totalDurationSec: decoded.duration || fallbackDurationSec,
        });
      } catch {
        // Fall back to real-time RMS frame history below.
      } finally {
        if (ctx) {
          await ctx.close().catch(() => undefined);
        }
      }
    }
  }

  return detectPausesFromFrames(fallbackFrameRms, {
    ...options,
    totalDurationSec: fallbackDurationSec,
  });
}
