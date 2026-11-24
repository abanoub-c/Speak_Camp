export const PREFERRED_AUDIO_MIME_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
  "audio/ogg;codecs=opus",
  "audio/ogg",
] as const;

export function selectSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return "audio/webm";
  }

  for (const mime of PREFERRED_AUDIO_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }

  return "";
}

export function normalizeAudioMimeType(mimeType: string): string {
  const base = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (base === "audio/webm") return "audio/webm";
  if (base === "audio/mp4" || base === "audio/x-m4a" || base === "audio/m4a") return "audio/mp4";
  if (base === "audio/ogg") return "audio/ogg";
  if (base === "audio/wav" || base === "audio/wave" || base === "audio/x-wav") return "audio/wav";
  if (base === "audio/mpeg" || base === "audio/mp3") return "audio/mpeg";
  return "audio/webm";
}

export function getAudioFileExtension(mimeType: string): string {
  const normalized = normalizeAudioMimeType(mimeType);
  switch (normalized) {
    case "audio/mp4":
      return "m4a";
    case "audio/ogg":
      return "ogg";
    case "audio/wav":
      return "wav";
    case "audio/mpeg":
      return "mp3";
    case "audio/webm":
    default:
      return "webm";
  }
}

export interface LiveAudioCapture {
  mediaRecorder: MediaRecorder;
  stream: MediaStream;
  audioContext: AudioContext | null;
  analyser: AnalyserNode | null;
  mimeType: string;
  getWaveformSamples: (target: Float32Array<ArrayBuffer>) => number;
  cleanup: () => void;
}

/**
 * Acquires microphone permission, creates a MediaRecorder with webm/mp4 fallback,
 * and attaches a Web Audio AnalyserNode for real-time waveform + RMS metering.
 */
export async function createLiveAudioCapture(): Promise<LiveAudioCapture> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new Error("Microphone recording is not supported in this browser.");
  }

  if (typeof MediaRecorder === "undefined") {
    throw new Error("MediaRecorder is not supported in this browser.");
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });

  const preferredMime = selectSupportedAudioMimeType();
  const options: MediaRecorderOptions = preferredMime ? { mimeType: preferredMime } : {};
  const mediaRecorder = new MediaRecorder(stream, options);
  const actualMime = mediaRecorder.mimeType || preferredMime || "audio/webm";

  let audioContext: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      audioContext = new AudioCtx();
      const source = audioContext.createMediaStreamSource(stream);
      analyser = audioContext.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);
    }
  } catch {
    audioContext = null;
    analyser = null;
  }

  function getWaveformSamples(target: Float32Array<ArrayBuffer>): number {
    if (!analyser) {
      target.fill(0);
      return 0;
    }
    analyser.getFloatTimeDomainData(target);
    let sumSq = 0;
    for (let i = 0; i < target.length; i++) {
      const v = target[i] ?? 0;
      sumSq += v * v;
    }
    return Math.sqrt(sumSq / Math.max(1, target.length));
  }

  function cleanup() {
    for (const track of stream.getTracks()) {
      track.stop();
    }
    if (audioContext && audioContext.state !== "closed") {
      void audioContext.close().catch(() => undefined);
    }
  }

  return {
    mediaRecorder,
    stream,
    audioContext,
    analyser,
    mimeType: actualMime,
    getWaveformSamples,
    cleanup,
  };
}
