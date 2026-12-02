import {
  calculatePcmDurationSeconds,
  extractWavPcm,
  wrapPcmAsWav,
} from "./wav";

export interface PaceCalibrationOptions {
  /** Number of spoken words in the script. */
  wordCount: number;
  /** Target speaking rate in words per minute (e.g. 105 for A2, 125 for B1). */
  targetWpm: number;
  /** Skip calibration if already within this fractional tolerance (default 0.06 = ±6%). */
  toleranceRatio?: number;
}

export interface PaceCalibrationResult {
  buffer: Buffer;
  durationSeconds: number;
  sampleRate: number;
  calibrated: boolean;
  pauseSecondsAdded: number;
  stretchFactor: number;
}

const MAX_WSOLA_STRETCH = 1.5;
const MIN_WSOLA_STRETCH = 0.78;
const MAX_PAUSE_ADD_PER_GAP_SEC = 0.72;
const MAX_TOTAL_GAP_SEC = 1.25;
const MIN_GAP_DURATION_SEC = 0.18;

/**
 * Converts little-endian 16-bit signed mono PCM Buffer into a normalized Float32Array (-1..1).
 */
function pcm16ToFloat32(pcm: Buffer): Float32Array {
  const sampleCount = Math.floor(pcm.byteLength / 2);
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    out[i] = pcm.readInt16LE(i * 2) / 32768;
  }
  return out;
}

/**
 * Converts a Float32Array (-1..1) back to a little-endian 16-bit signed mono PCM Buffer
 * with hard clamping to avoid wrap-around distortion.
 */
function float32ToPcm16(samples: Float32Array): Buffer {
  const out = Buffer.allocUnsafe(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]!));
    const intVal = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    out.writeInt16LE(Math.max(-32768, Math.min(32767, intVal)), i * 2);
  }
  return out;
}

interface SilentGap {
  startSample: number;
  endSample: number;
  durationSec: number;
}

/**
 * Detects natural interior silence valleys (inter-sentence / inter-clause breath pauses)
 * in normalized mono audio using 20ms RMS frames.
 */
export function detectInteriorSilentGaps(
  samples: Float32Array,
  sampleRate: number,
  minGapSec = MIN_GAP_DURATION_SEC,
): SilentGap[] {
  const frameSize = Math.max(160, Math.round(sampleRate * 0.02)); // 20ms frames
  const frameCount = Math.floor(samples.length / frameSize);
  if (frameCount < 10) return [];

  const rmsValues = new Float32Array(frameCount);
  let peakRms = 0;
  for (let f = 0; f < frameCount; f++) {
    const offset = f * frameSize;
    let sumSq = 0;
    for (let i = 0; i < frameSize; i++) {
      const s = samples[offset + i]!;
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / frameSize);
    rmsValues[f] = rms;
    if (rms > peakRms) peakRms = rms;
  }

  if (peakRms < 0.005) return [];

  // Adaptive quiet threshold catches breath pauses without touching soft consonants
  const silenceThreshold = Math.max(0.006, peakRms * 0.035);
  const minFrames = Math.max(2, Math.ceil(minGapSec / 0.02));

  // Ignore leading and trailing silence regions
  let firstSpeechFrame = 0;
  while (firstSpeechFrame < frameCount && rmsValues[firstSpeechFrame]! < silenceThreshold) {
    firstSpeechFrame += 1;
  }
  let lastSpeechFrame = frameCount - 1;
  while (lastSpeechFrame > firstSpeechFrame && rmsValues[lastSpeechFrame]! < silenceThreshold) {
    lastSpeechFrame -= 1;
  }

  const gaps: SilentGap[] = [];
  let gapStart = -1;

  for (let f = firstSpeechFrame; f <= lastSpeechFrame; f++) {
    const isSilent = rmsValues[f]! < silenceThreshold;
    if (isSilent && gapStart === -1) {
      gapStart = f;
    } else if (!isSilent && gapStart !== -1) {
      const lenFrames = f - gapStart;
      if (lenFrames >= minFrames) {
        const startSample = gapStart * frameSize;
        const endSample = f * frameSize;
        gaps.push({
          startSample,
          endSample,
          durationSec: (endSample - startSample) / sampleRate,
        });
      }
      gapStart = -1;
    }
  }

  return gaps;
}

/**
 * Gently expands existing interior breath/sentence pauses by inserting clean,
 * cosine-crossfaded silence at the midpoint of each detected pause valley.
 * Never alters phonemes and adds zero clicks or pops.
 */
export function expandNaturalPausesInPcm(
  samples: Float32Array,
  sampleRate: number,
  desiredExtraSec: number,
): { samples: Float32Array; addedSeconds: number } {
  if (desiredExtraSec <= 0.25 || samples.length < sampleRate) {
    return { samples, addedSeconds: 0 };
  }

  // Prefer clear sentence breaks (>= 240ms); fall back to clause breaks (>= 180ms) if few
  let gaps = detectInteriorSilentGaps(samples, sampleRate, 0.24);
  if (gaps.length < 3) {
    gaps = detectInteriorSilentGaps(samples, sampleRate, MIN_GAP_DURATION_SEC);
  }
  if (gaps.length === 0) {
    return { samples, addedSeconds: 0 };
  }

  // Distribute desired extra time proportionally across gaps, capped naturally per gap
  const perGapTarget = desiredExtraSec / gaps.length;
  const insertions: Array<{ splitSample: number; extraSamples: number }> = [];
  let totalExtraSamples = 0;

  for (const gap of gaps) {
    const maxAllowedAdd = Math.max(0, Math.min(MAX_PAUSE_ADD_PER_GAP_SEC, MAX_TOTAL_GAP_SEC - gap.durationSec));
    const addSec = Math.min(perGapTarget, maxAllowedAdd);
    const extraSamples = Math.round(addSec * sampleRate);
    if (extraSamples > 0) {
      const splitSample = Math.floor((gap.startSample + gap.endSample) / 2);
      insertions.push({ splitSample, extraSamples });
      totalExtraSamples += extraSamples;
    }
  }

  if (totalExtraSamples <= 0) {
    return { samples, addedSeconds: 0 };
  }

  const out = new Float32Array(samples.length + totalExtraSamples);
  const fadeSamples = Math.min(240, Math.round(sampleRate * 0.01)); // 10ms click-free fade
  let readPos = 0;
  let writePos = 0;

  for (const ins of insertions) {
    const segLen = Math.max(0, ins.splitSample - readPos);
    if (segLen > 0) {
      out.set(samples.subarray(readPos, ins.splitSample), writePos);
      // Smooth cosine fade-out right before the inserted silence
      const fadeOutLen = Math.min(fadeSamples, segLen);
      for (let i = 0; i < fadeOutLen; i++) {
        const gain = 0.5 * (1 + Math.cos((Math.PI * (i + 1)) / fadeOutLen));
        const targetIdx = writePos + segLen - fadeOutLen + i;
        out[targetIdx] = (out[targetIdx] ?? 0) * gain;
      }
      writePos += segLen;
    }

    // Inserted silence is already zero-initialized in Float32Array
    writePos += ins.extraSamples;
    readPos = ins.splitSample;

    // Smooth cosine fade-in right after the inserted silence (applied on next segment copy)
    const remaining = samples.length - readPos;
    const fadeInLen = Math.min(fadeSamples, remaining);
    if (fadeInLen > 0) {
      // Pre-copy fade-in slice so the next segment starts seamlessly
      for (let i = 0; i < fadeInLen; i++) {
        const gain = 0.5 * (1 - Math.cos((Math.PI * i) / fadeInLen));
        out[writePos + i] = samples[readPos + i]! * gain;
      }
      writePos += fadeInLen;
      readPos += fadeInLen;
    }
  }

  if (readPos < samples.length) {
    out.set(samples.subarray(readPos), writePos);
  }

  return {
    samples: out,
    addedSeconds: Math.round((totalExtraSamples / sampleRate) * 100) / 100,
  };
}

/**
 * Pitch-preserving WSOLA (Waveform Similarity Overlap-Add) time-stretching for mono speech.
 *
 * - `stretchFactor > 1.0` slows speech down cleanly (longer duration, same pitch)
 * - `stretchFactor < 1.0` speeds speech up cleanly (shorter duration, same pitch)
 *
 * Uses a 32ms periodic Hann window with exact 50% overlap (unity COLA sum = 1.0) and a
 * ±12ms template cross-correlation search to align vocal pitch periods seamlessly.
 */
export function timeStretchPcmWsola(
  input: Float32Array,
  sampleRate: number,
  stretchFactor: number,
): Float32Array {
  if (
    !Number.isFinite(stretchFactor) ||
    Math.abs(stretchFactor - 1.0) < 0.015 ||
    input.length < Math.round(sampleRate * 0.1)
  ) {
    return input;
  }

  const clampedFactor = Math.max(MIN_WSOLA_STRETCH, Math.min(MAX_WSOLA_STRETCH, stretchFactor));

  // Even 32ms window (768 samples at 24 kHz) with exact 50% synthesis hop (384 samples)
  const halfWin = Math.max(128, Math.round(sampleRate * 0.016));
  const winSize = halfWin * 2;
  const synthHop = halfWin;
  const analysisHop = synthHop / clampedFactor;
  // ±12ms search radius covers full pitch period even for deep male voices (~85 Hz)
  const searchDelta = Math.max(64, Math.round(sampleRate * 0.012));

  // Precompute periodic Hann window: hann[i] + hann[i + halfWin] === 1.0 identically
  const hann = new Float32Array(winSize);
  for (let i = 0; i < winSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / winSize));
  }

  const outputLength = Math.max(winSize, Math.round(input.length * clampedFactor));
  const output = new Float32Array(outputLength);
  const maxStart = input.length - winSize;
  if (maxStart <= 0) {
    return input;
  }

  // Copy initial half-window cleanly without fade-in dip
  for (let i = 0; i < halfWin; i++) {
    output[i] = input[i]!;
  }
  for (let i = halfWin; i < winSize; i++) {
    output[i] = input[i]! * hann[i]!;
  }

  let prevInPos = 0;
  let outPos = synthHop;
  let frameIndex = 1;
  // Subsample stride=2 during correlation keeps search ~2× faster with identical pitch alignment
  const corrStride = sampleRate >= 22050 ? 2 : 1;

  while (outPos + winSize <= outputLength) {
    const nominalInPos = Math.round(frameIndex * analysisHop);
    if (nominalInPos >= maxStart) break;

    // Natural continuation of previous frame in the original waveform
    const naturalPos = Math.min(maxStart, prevInPos + synthHop);
    const searchMin = Math.max(0, nominalInPos - searchDelta);
    const searchMax = Math.min(maxStart, nominalInPos + searchDelta);

    let bestPos = nominalInPos;
    let bestScore = -Infinity;

    // Precompute reference energy once per frame
    let refEnergy = 0;
    for (let k = 0; k < winSize; k += corrStride) {
      const r = input[naturalPos + k]!;
      refEnergy += r * r;
    }

    if (refEnergy > 1e-7) {
      for (let cand = searchMin; cand <= searchMax; cand += corrStride) {
        let dot = 0;
        let candEnergy = 0;
        for (let k = 0; k < winSize; k += corrStride) {
          const r = input[naturalPos + k]!;
          const c = input[cand + k]!;
          dot += r * c;
          candEnergy += c * c;
        }
        const denom = Math.sqrt(refEnergy * candEnergy) + 1e-9;
        const score = dot / denom;
        if (score > bestScore) {
          bestScore = score;
          bestPos = cand;
        }
      }
    }

    for (let k = 0; k < winSize; k++) {
      output[outPos + k] = (output[outPos + k] ?? 0) + input[bestPos + k]! * hann[k]!;
    }

    prevInPos = bestPos;
    outPos += synthHop;
    frameIndex += 1;
  }

  // Trim any trailing unwritten tail cleanly
  const finalLength = Math.min(outputLength, outPos + halfWin);
  return output.subarray(0, finalLength);
}

/**
 * Calibrates a mono 16-bit WAV clip so its actual speaking pace matches `targetWpm`
 * (and therefore lasts ~60s for a `targetWpm`-word script) across BOTH Gemini TTS
 * and Deepgram Aura-2.
 *
 * Strategy when audio is faster than `targetWpm`:
 * 1. Gently expand natural interior sentence/clause pauses (up to ~40% of the needed time)
 *    so learners get realistic teacher-style breathing room without altering phonemes.
 * 2. Apply pitch-preserving WSOLA time-stretching for the remaining delta so the speaker's
 *    voice pitch stays 100% natural and actual WPM lands right on `targetWpm`.
 */
export function calibrateWavPaceToTargetWpm(
  wavBuffer: Buffer,
  options: PaceCalibrationOptions,
): PaceCalibrationResult {
  const extracted = extractWavPcm(wavBuffer);
  const currentDurationSec = calculatePcmDurationSeconds(
    extracted.pcm.byteLength,
    extracted.sampleRate,
    extracted.channels,
    extracted.bitsPerSample,
  );

  // Only process standard 16-bit mono PCM with valid wordCount & targetWpm
  if (
    extracted.channels !== 1 ||
    extracted.bitsPerSample !== 16 ||
    currentDurationSec < 3 ||
    options.wordCount < 10 ||
    !Number.isFinite(options.targetWpm) ||
    options.targetWpm <= 0
  ) {
    return {
      buffer: wavBuffer,
      durationSeconds: currentDurationSec,
      sampleRate: extracted.sampleRate,
      calibrated: false,
      pauseSecondsAdded: 0,
      stretchFactor: 1.0,
    };
  }

  const targetDurationSec = (options.wordCount / options.targetWpm) * 60;
  const ratio = targetDurationSec / currentDurationSec;
  const tolerance = options.toleranceRatio ?? 0.06;

  // Already within ±6% of target WPM — keep original audio untouched!
  if (Math.abs(ratio - 1.0) <= tolerance) {
    return {
      buffer: wavBuffer,
      durationSeconds: currentDurationSec,
      sampleRate: extracted.sampleRate,
      calibrated: false,
      pauseSecondsAdded: 0,
      stretchFactor: 1.0,
    };
  }

  let samples = pcm16ToFloat32(extracted.pcm);
  let pauseSecondsAdded = 0;

  // Step 1: If audio needs slowing down, allocate up to ~38% of needed time to natural sentence pauses
  if (ratio > 1.06) {
    const neededExtraSec = targetDurationSec - currentDurationSec;
    const pauseBudgetSec = neededExtraSec * 0.38;
    const expanded = expandNaturalPausesInPcm(samples, extracted.sampleRate, pauseBudgetSec);
    samples = expanded.samples;
    pauseSecondsAdded = expanded.addedSeconds;
  }

  // Step 2: Apply pitch-preserving WSOLA for the remaining duration delta
  const durationAfterPauses = samples.length / extracted.sampleRate;
  const remainingStretch = targetDurationSec / Math.max(1, durationAfterPauses);
  const appliedStretch = Math.max(
    MIN_WSOLA_STRETCH,
    Math.min(MAX_WSOLA_STRETCH, remainingStretch),
  );

  if (Math.abs(appliedStretch - 1.0) >= 0.02) {
    samples = timeStretchPcmWsola(samples, extracted.sampleRate, appliedStretch);
  }

  const nextPcm = float32ToPcm16(samples);
  const nextWav = wrapPcmAsWav(nextPcm, {
    sampleRate: extracted.sampleRate,
    channels: 1,
    bitsPerSample: 16,
  });
  const nextDurationSec = calculatePcmDurationSeconds(
    nextPcm.byteLength,
    extracted.sampleRate,
    1,
    16,
  );

  return {
    buffer: nextWav,
    durationSeconds: nextDurationSec,
    sampleRate: extracted.sampleRate,
    calibrated: true,
    pauseSecondsAdded,
    stretchFactor: Math.round(appliedStretch * 100) / 100,
  };
}
