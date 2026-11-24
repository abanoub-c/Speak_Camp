/**
 * Pure PCM <-> WAV audio helpers for Gemini TTS output (`audio/L16;codec=pcm;rate=24000`).
 * Gemini TTS returns raw 16-bit signed little-endian mono PCM at 24 kHz without a RIFF header.
 */

const DEFAULT_SAMPLE_RATE = 24000;
const DEFAULT_CHANNELS = 1;
const DEFAULT_BITS_PER_SAMPLE = 16;

export interface WavHeaderOptions {
  sampleRate?: number;
  channels?: number;
  bitsPerSample?: number;
}

export interface NormalizedWavAudio {
  buffer: Buffer;
  mimeType: "audio/wav";
  durationSeconds: number;
  sampleRate: number;
}

/**
 * Extracts sample rate from a MIME type such as `audio/L16;codec=pcm;rate=24000`.
 */
export function parsePcmSampleRate(mimeType?: string): number {
  if (!mimeType) return DEFAULT_SAMPLE_RATE;
  const match = /rate=(\d{4,6})/i.exec(mimeType);
  if (!match?.[1]) return DEFAULT_SAMPLE_RATE;
  const parsed = Number.parseInt(match[1], 10);
  if (!Number.isFinite(parsed) || parsed < 8000 || parsed > 96000) {
    return DEFAULT_SAMPLE_RATE;
  }
  return parsed;
}

/**
 * Returns true if the buffer already starts with a standard RIFF/WAVE header.
 */
export function isWavBuffer(buffer: Buffer): boolean {
  if (buffer.byteLength < 44) return false;
  return (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WAVE"
  );
}

/**
 * Computes exact duration in seconds for raw PCM audio bytes.
 */
export function calculatePcmDurationSeconds(
  pcmByteLength: number,
  sampleRate = DEFAULT_SAMPLE_RATE,
  channels = DEFAULT_CHANNELS,
  bitsPerSample = DEFAULT_BITS_PER_SAMPLE,
): number {
  const bytesPerSample = Math.max(1, bitsPerSample / 8);
  const byteRate = Math.max(1, sampleRate * channels * bytesPerSample);
  return Math.round((Math.max(0, pcmByteLength) / byteRate) * 100) / 100;
}

/**
 * Prepends a 44-byte RIFF/WAVE PCM header to raw linear PCM bytes.
 */
export function wrapPcmAsWav(pcm: Buffer, options: WavHeaderOptions = {}): Buffer {
  const sampleRate = options.sampleRate ?? DEFAULT_SAMPLE_RATE;
  const channels = options.channels ?? DEFAULT_CHANNELS;
  const bitsPerSample = options.bitsPerSample ?? DEFAULT_BITS_PER_SAMPLE;

  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const dataSize = pcm.byteLength;
  const header = Buffer.alloc(44);

  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + dataSize, 4);
  header.write("WAVE", 8, "ascii");

  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16); // PCM fmt chunk size
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);

  header.write("data", 36, "ascii");
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcm]);
}

/**
 * Extracts sample rate and duration from an existing WAV buffer header.
 */
export function inspectWavHeader(buffer: Buffer): { sampleRate: number; durationSeconds: number } {
  if (!isWavBuffer(buffer)) {
    return { sampleRate: DEFAULT_SAMPLE_RATE, durationSeconds: 0 };
  }
  const channels = Math.max(1, buffer.readUInt16LE(22));
  const sampleRate = Math.max(8000, buffer.readUInt32LE(24));
  const bitsPerSample = Math.max(8, buffer.readUInt16LE(34));
  const dataBytes = Math.max(0, buffer.byteLength - 44);
  return {
    sampleRate,
    durationSeconds: calculatePcmDurationSeconds(dataBytes, sampleRate, channels, bitsPerSample),
  };
}

/**
 * Ensures audio bytes returned by Gemini TTS are a valid browser-playable WAV file.
 */
export function ensureWavAudio(raw: Buffer, mimeType?: string): NormalizedWavAudio {
  if (isWavBuffer(raw)) {
    const info = inspectWavHeader(raw);
    return {
      buffer: raw,
      mimeType: "audio/wav",
      durationSeconds: info.durationSeconds,
      sampleRate: info.sampleRate,
    };
  }

  const sampleRate = parsePcmSampleRate(mimeType);
  const wavBuffer = wrapPcmAsWav(raw, {
    sampleRate,
    channels: DEFAULT_CHANNELS,
    bitsPerSample: DEFAULT_BITS_PER_SAMPLE,
  });

  return {
    buffer: wavBuffer,
    mimeType: "audio/wav",
    durationSeconds: calculatePcmDurationSeconds(
      raw.byteLength,
      sampleRate,
      DEFAULT_CHANNELS,
      DEFAULT_BITS_PER_SAMPLE,
    ),
    sampleRate,
  };
}
