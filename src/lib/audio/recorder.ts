export const PREFERRED_AUDIO_MIME_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
  "audio/ogg;codecs=opus",
  "audio/ogg",
] as const;

export interface AudioInputDevice {
  deviceId: string;
  label: string;
}

export interface LiveAudioCaptureOptions {
  /** Specific audio input deviceId from `listAudioInputDevices()`. */
  deviceId?: string;
  /**
   * When true, disables browser noise suppression & auto-gain (raw mic capture).
   * Note: `echoCancellation` is ALWAYS false for solo speaking recordings so Windows
   * doesn't switch Bluetooth/Realtek headsets into silent Hands-Free call mode.
   */
  rawMode?: boolean;
}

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

export async function listAudioInputDevices(): Promise<AudioInputDevice[]> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === "audioinput")
      .map((d, idx) => ({
        deviceId: d.deviceId,
        label: d.label?.trim() || `Microphone ${idx + 1}`,
      }));
  } catch {
    return [];
  }
}

export interface LiveAudioCapture {
  mediaRecorder: MediaRecorder;
  stream: MediaStream;
  audioContext: AudioContext | null;
  analyser: AnalyserNode | null;
  mimeType: string;
  deviceLabel: string;
  deviceId: string;
  isTrackMuted: () => boolean;
  getWaveformSamples: (target: Float32Array<ArrayBuffer>) => number;
  cleanup: () => void;
}

/**
 * Acquires microphone permission, creates a MediaRecorder with webm/mp4 fallback,
 * and attaches a running Web Audio AnalyserNode for real-time waveform + RMS metering.
 */
export async function createLiveAudioCapture(
  captureOptions: LiveAudioCaptureOptions = {},
): Promise<LiveAudioCapture> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new Error("Microphone recording is not supported in this browser.");
  }

  if (typeof MediaRecorder === "undefined") {
    throw new Error("MediaRecorder is not supported in this browser.");
  }

  // Keep echoCancellation off for solo recording so Windows Bluetooth/Realtek mics
  // stay in full-bandwidth mode instead of dropping to silent Hands-Free call mode.
  const audioConstraints: MediaTrackConstraints = {
    echoCancellation: false,
    noiseSuppression: !captureOptions.rawMode,
    autoGainControl: !captureOptions.rawMode,
    ...(captureOptions.deviceId && captureOptions.deviceId !== "default"
      ? { deviceId: { exact: captureOptions.deviceId } }
      : {}),
  };

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
  } catch (err) {
    // If a previously saved deviceId was unplugged (OverconstrainedError / NotFoundError),
    // gracefully fall back to the browser's default microphone.
    if (
      captureOptions.deviceId &&
      err instanceof DOMException &&
      (err.name === "OverconstrainedError" || err.name === "NotFoundError")
    ) {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: !captureOptions.rawMode,
          autoGainControl: !captureOptions.rawMode,
        },
      });
    } else {
      throw err;
    }
  }

  const audioTrack = stream.getAudioTracks()[0];
  if (audioTrack) {
    audioTrack.enabled = true;
  }
  const deviceLabel = audioTrack?.label?.trim() || "Default microphone";
  const deviceId = audioTrack?.getSettings().deviceId || captureOptions.deviceId || "default";

  const preferredMime = selectSupportedAudioMimeType();
  // 64 kbps Opus/AAC preserves full speech clarity while keeping a 4-minute round under ~2 MB.
  const baseOptions: MediaRecorderOptions = {
    ...(preferredMime ? { mimeType: preferredMime } : {}),
    audioBitsPerSecond: 64_000,
  };
  let mediaRecorder: MediaRecorder;
  try {
    mediaRecorder = new MediaRecorder(stream, baseOptions);
  } catch {
    mediaRecorder = new MediaRecorder(stream, preferredMime ? { mimeType: preferredMime } : {});
  }
  const actualMime = mediaRecorder.mimeType || preferredMime || "audio/webm";

  let audioContext: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let silentGain: GainNode | null = null;

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      audioContext = new AudioCtx();
      if (audioContext.state === "suspended") {
        await audioContext.resume().catch(() => undefined);
      }

      const source = audioContext.createMediaStreamSource(stream);
      analyser = audioContext.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.72;

      // Connect through a zero-gain node to destination so Chromium always pulls
      // audio frames through the AnalyserNode without playing mic feedback.
      silentGain = audioContext.createGain();
      silentGain.gain.value = 0;

      source.connect(analyser);
      analyser.connect(silentGain);
      silentGain.connect(audioContext.destination);
    }
  } catch {
    audioContext = null;
    analyser = null;
    silentGain = null;
  }

  function isTrackMuted(): boolean {
    const track = stream.getAudioTracks()[0];
    return Boolean(!track || track.muted || track.readyState !== "live");
  }

  function getWaveformSamples(target: Float32Array<ArrayBuffer>): number {
    if (!analyser) {
      target.fill(0);
      return 0;
    }
    if (audioContext && audioContext.state === "suspended") {
      void audioContext.resume().catch(() => undefined);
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
    if (silentGain) {
      try {
        silentGain.disconnect();
      } catch {
        // ignore
      }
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
    deviceLabel,
    deviceId,
    isTrackMuted,
    getWaveformSamples,
    cleanup,
  };
}
