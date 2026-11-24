"use client";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: {
    readonly length: number;
    [index: number]: SpeechRecognitionResultLike | undefined;
  };
}

interface SpeechRecognitionInstanceLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isLiveCaptionsSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export interface LiveCaptionsController {
  start(): void;
  stop(): void;
}

/**
 * Lightweight browser Web Speech API wrapper for live preview captions during Repeat Talk.
 * Never throws on unsupported browsers; final verbatim transcripts always come from server STT.
 */
export function createLiveCaptionsController(
  onUpdate: (payload: { finalText: string; interimText: string }) => void,
): LiveCaptionsController {
  let recognition: SpeechRecognitionInstanceLike | null = null;
  let active = false;
  let committed = "";

  const start = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    if (active) return;

    active = true;
    committed = "";

    const instance = new Ctor();
    instance.continuous = true;
    instance.interimResults = true;
    instance.lang = "en-US";

    instance.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const alt = result?.[0];
        if (!result || !alt?.transcript) continue;
        if (result.isFinal) {
          committed = `${committed} ${alt.transcript.trim()}`.trim();
        } else {
          interim = `${interim} ${alt.transcript.trim()}`.trim();
        }
      }
      onUpdate({ finalText: committed, interimText: interim });
    };

    instance.onerror = (event) => {
      // Non-fatal browser speech API errors (e.g. "no-speech" or "aborted")
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        active = false;
      }
    };

    instance.onend = () => {
      // Chrome stops recognition after ~60s of speech; auto-restart while round is active.
      if (active) {
        try {
          instance.start();
        } catch {
          // ignore if already restarting
        }
      }
    };

    recognition = instance;
    try {
      instance.start();
    } catch {
      active = false;
    }
  };

  const stop = () => {
    active = false;
    if (recognition) {
      recognition.onend = null;
      recognition.onresult = null;
      recognition.onerror = null;
      try {
        recognition.stop();
      } catch {
        // ignore
      }
      recognition = null;
    }
  };

  return { start, stop };
}
