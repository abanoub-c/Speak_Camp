"use client";

import * as React from "react";
import {
  ExternalLink,
  Gauge,
  Lightbulb,
  Loader2,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/sonner";
import {
  buildArticulationTip,
  buildYouGlishUrl,
  normalizePronunciationWord,
  type PronunciationAccent,
  type PronunciationGuidePayload,
} from "@/lib/ai/pronunciation-guide";
import { cn } from "@/lib/utils";

const ACCENTS: readonly PronunciationAccent[] = ["US", "UK", "AU"];

// Module-level client cache so re-opening the same word + accent is instant.
const guideCache = new Map<string, PronunciationGuidePayload>();

export interface WordPronunciationCoachProps {
  word: string;
  accuracy?: number;
  issue?: string;
  defaultAccent?: PronunciationAccent;
  onClose?: () => void;
  className?: string;
}

function speakWithBrowserFallback(
  text: string,
  accent: PronunciationAccent,
  rate: number,
  onDone: () => void,
): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return false;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = accent === "UK" ? "en-GB" : accent === "AU" ? "en-AU" : "en-US";
    utterance.rate = rate;
    utterance.onend = onDone;
    utterance.onerror = onDone;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

/**
 * 3-Layer Hybrid Pronunciation Word Coach:
 * 1. Real native speaker audio (Free Dictionary API) -> cached Deepgram Aura-2 / Gemini TTS -> Web Speech fallback
 * 2. IPA + syllable-stressed respelling + actionable mouth/tongue placement tip
 * 3. Normal (1.0×) & Slow (0.7×) pitch-preserved playback + 1-click YouGlish native-in-context link
 */
export function WordPronunciationCoach({
  word,
  accuracy,
  issue,
  defaultAccent = "US",
  onClose,
  className,
}: WordPronunciationCoachProps) {
  const cleanWord = React.useMemo(() => normalizePronunciationWord(word) || word.trim(), [word]);
  const [accent, setAccent] = React.useState<PronunciationAccent>(defaultAccent);
  const [guide, setGuide] = React.useState<PronunciationGuidePayload | null>(() => {
    const key = `${cleanWord.toLowerCase()}:${defaultAccent}:${issue ?? ""}`;
    return guideCache.get(key) ?? null;
  });
  const [loading, setLoading] = React.useState<boolean>(() => !guide);
  const [playingMode, setPlayingMode] = React.useState<"normal" | "slow" | null>(null);
  const [activeAudioSource, setActiveAudioSource] = React.useState<"native" | "tts" | "browser">(
    "native",
  );

  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const playSeqRef = React.useRef(0);

  const stopAudio = React.useCallback(() => {
    playSeqRef.current += 1;
    const el = audioRef.current;
    if (el) {
      el.onended = null;
      el.onerror = null;
      el.pause();
      try {
        el.currentTime = 0;
      } catch {
        // ignore if metadata isn't loaded
      }
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setPlayingMode(null);
  }, []);

  React.useEffect(() => {
    return () => {
      stopAudio();
      audioRef.current = null;
    };
  }, [stopAudio]);

  // Fetch dictionary IPA, native audio URL, syllable respelling, and mouth tip.
  React.useEffect(() => {
    stopAudio();
    const cacheKey = `${cleanWord.toLowerCase()}:${accent}:${issue ?? ""}`;
    const cached = guideCache.get(cacheKey);
    if (cached) {
      setGuide(cached);
      setActiveAudioSource(cached.audioSource);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);

    const params = new URLSearchParams({ word: cleanWord, accent });
    if (issue?.trim()) {
      params.set("issue", issue.trim());
    }

    fetch(`/api/pronunciation/guide?${params.toString()}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error("Guide unavailable");
        const data = (await res.json()) as PronunciationGuidePayload;
        guideCache.set(cacheKey, data);
        setGuide(data);
        setActiveAudioSource(data.audioSource);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        const fallbackUrl = `/api/pronunciation/audio?word=${encodeURIComponent(cleanWord)}&accent=${encodeURIComponent(accent)}`;
        const fallbackPayload: PronunciationGuidePayload = {
          word: cleanWord,
          ipa: null,
          respelling: null,
          partOfSpeech: null,
          definition: null,
          audioUrl: fallbackUrl,
          fallbackAudioUrl: fallbackUrl,
          audioSource: "tts",
          accent,
          youglishUrl: buildYouGlishUrl(cleanWord, accent),
          mouthTip: buildArticulationTip(issue, null),
        };
        setGuide(fallbackPayload);
        setActiveAudioSource("tts");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [accent, cleanWord, issue, stopAudio]);

  const playUrl = React.useCallback(
    async (url: string, rate: number, seq: number): Promise<boolean> => {
      return new Promise<boolean>((resolve) => {
        if (seq !== playSeqRef.current) {
          resolve(true);
          return;
        }
        let el = audioRef.current;
        if (!el) {
          el = new Audio();
          audioRef.current = el;
        }
        el.onended = () => {
          if (seq === playSeqRef.current) {
            setPlayingMode(null);
          }
          resolve(true);
        };
        el.onerror = () => {
          resolve(false);
        };
        el.src = url;
        el.playbackRate = rate;
        // Keep natural pitch during 0.7× slow playback across browsers.
        const pitchEl = el as HTMLAudioElement & {
          preservesPitch?: boolean;
          webkitPreservesPitch?: boolean;
        };
        if (typeof pitchEl.preservesPitch === "boolean") {
          pitchEl.preservesPitch = true;
        }
        if (typeof pitchEl.webkitPreservesPitch === "boolean") {
          pitchEl.webkitPreservesPitch = true;
        }

        el.play().catch(() => resolve(false));
      });
    },
    [],
  );

  const handlePlay = React.useCallback(
    async (mode: "normal" | "slow") => {
      const rate = mode === "slow" ? 0.7 : 1.0;
      if (playingMode === mode) {
        stopAudio();
        return;
      }

      stopAudio();
      const seq = playSeqRef.current;
      setPlayingMode(mode);

      const primaryUrl =
        guide?.audioUrl ??
        `/api/pronunciation/audio?word=${encodeURIComponent(cleanWord)}&accent=${encodeURIComponent(accent)}`;
      const fallbackUrl =
        guide?.fallbackAudioUrl ??
        `/api/pronunciation/audio?word=${encodeURIComponent(cleanWord)}&accent=${encodeURIComponent(accent)}`;

      // 1. Try primary audio (native human MP3 if present, otherwise cached Aura-2/Gemini TTS).
      const primaryOk = await playUrl(primaryUrl, rate, seq);
      if (primaryOk || seq !== playSeqRef.current) {
        return;
      }

      // 2. If external native MP3 failed, seamlessly try server TTS audio.
      if (fallbackUrl !== primaryUrl) {
        setActiveAudioSource("tts");
        const fallbackOk = await playUrl(fallbackUrl, rate, seq);
        if (fallbackOk || seq !== playSeqRef.current) {
          return;
        }
      }

      // 3. Final zero-failure fallback: browser Web Speech API.
      setActiveAudioSource("browser");
      const spoke = speakWithBrowserFallback(cleanWord, accent, rate, () => {
        if (seq === playSeqRef.current) {
          setPlayingMode(null);
        }
      });
      if (!spoke && seq === playSeqRef.current) {
        setPlayingMode(null);
        toast.error("Audio playback is unavailable in this browser.");
      }
    },
    [accent, cleanWord, guide, playUrl, playingMode, stopAudio],
  );

  const displayYouGlishUrl = guide?.youglishUrl ?? buildYouGlishUrl(cleanWord, accent);
  const displayTip = guide?.mouthTip ?? buildArticulationTip(issue, guide?.ipa);

  return (
    <div
      role="region"
      aria-label={`Pronunciation coach for ${cleanWord}`}
      className={cn(
        "rounded-[var(--radius-md)] border border-m-pron/35 bg-bg-subtle p-4 shadow-card",
        className,
      )}
    >
      {/* Top header row: Word + Badges + Accent switcher + Close */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-display text-[19px] font-bold text-text">{cleanWord}</span>
            {typeof accuracy === "number" && (
              <Badge variant={accuracy < 60 ? "danger" : "warning"} className="font-num">
                {Math.round(accuracy)}% accuracy
              </Badge>
            )}
            <Badge variant={activeAudioSource === "native" ? "green" : "info"} className="gap-1">
              {activeAudioSource === "native" ? (
                <>
                  <Volume2 className="h-3 w-3" aria-hidden="true" />
                  Native audio
                </>
              ) : activeAudioSource === "browser" ? (
                "Browser voice"
              ) : (
                <>
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  AI voice
                </>
              )}
            </Badge>
          </div>

          {loading ? (
            <div className="flex items-center gap-2 pt-1">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-4 w-24" />
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5 text-[13px]">
              {guide?.respelling && (
                <span className="rounded-[var(--radius-sm)] bg-surface px-2 py-0.5 font-semibold tracking-wide text-m-pron">
                  Say: {guide.respelling}
                </span>
              )}
              {guide?.ipa && (
                <span className="font-mono text-[13px] text-text-muted">{guide.ipa}</span>
              )}
              {guide?.partOfSpeech && (
                <span className="text-[12px] italic text-text-faint">{guide.partOfSpeech}</span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {/* US / UK / AU accent selector */}
          <div
            role="group"
            aria-label="Pronunciation accent"
            className="inline-flex rounded-[var(--radius-sm)] border border-border bg-surface p-0.5"
          >
            {ACCENTS.map((acc) => {
              const selected = accent === acc;
              return (
                <button
                  key={acc}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setAccent(acc)}
                  className={cn(
                    "rounded-[6px] px-2 py-0.5 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-focus",
                    selected
                      ? "bg-primary text-primary-fg"
                      : "text-text-muted hover:text-text",
                  )}
                >
                  {acc}
                </button>
              );
            })}
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close pronunciation coach"
              className="rounded-[var(--radius-sm)] p-1 text-text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-2 focus-visible:outline-focus"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Short dictionary definition for quick meaning check */}
      {!loading && guide?.definition && (
        <p className="mt-2 text-[12px] text-text-faint">{guide.definition}</p>
      )}

      {/* Playback controls: 1.0x Normal + 0.7x Slow + YouGlish native clips */}
      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant={playingMode === "normal" ? "primary" : "secondary"}
          onClick={() => void handlePlay("normal")}
          disabled={loading}
        >
          {playingMode === "normal" ? (
            <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" aria-hidden="true" />
          ) : (
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {playingMode === "normal" ? "Playing…" : "Listen (1.0×)"}
        </Button>

        <Button
          type="button"
          size="sm"
          variant={playingMode === "slow" ? "primary" : "outline"}
          onClick={() => void handlePlay("slow")}
          disabled={loading}
        >
          {playingMode === "slow" ? (
            <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" aria-hidden="true" />
          ) : (
            <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {playingMode === "slow" ? "Playing slow…" : "Slow (0.7×)"}
        </Button>

        <Button asChild size="sm" variant="ghost" className="text-text-muted hover:text-text">
          <a href={displayYouGlishUrl} target="_blank" rel="noopener noreferrer">
            Hear real natives (YouGlish)
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </Button>
      </div>

      {/* AI Issue + Mouth/Tongue placement tip */}
      {(issue || displayTip) && (
        <div className="mt-3 space-y-1.5 rounded-[var(--radius-sm)] border border-border bg-surface px-3.5 py-2.5 text-[12px]">
          {issue && (
            <p className="text-text">
              <span className="font-semibold text-danger">Spotted: </span>
              {issue}
            </p>
          )}
          {displayTip && (
            <p className="flex items-start gap-1.5 text-text-muted">
              <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span>
                <span className="font-semibold text-text">How to say it: </span>
                {displayTip}
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
