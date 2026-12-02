import type { TranscriptCue, TranscriptCueWord } from "@/types/domain";

export interface YouTubeFetchedTranscript {
  cues: TranscriptCue[];
  durationSeconds: number;
  languageCode: string | null;
  source: "manual" | "auto" | "none";
}

interface CaptionTrack {
  baseUrl?: string;
  languageCode?: string;
  kind?: string;
  isTranslatable?: boolean;
}

interface Json3Segment {
  utf8?: string;
  tOffsetMs?: number;
}

export interface Json3Event {
  tStartMs?: number;
  dDurationMs?: number;
  segs?: Json3Segment[];
}

const YOUTUBE_WATCH_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Accept-Language": "en-US,en;q=0.9",
};

const INNERTUBE_ANDROID_CLIENT = {
  clientName: "ANDROID",
  clientVersion: "20.10.38",
  hl: "en",
  gl: "US",
};

/**
 * Decodes common HTML entities found in YouTube caption XML/JSON3 text.
 */
export function decodeCaptionEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, code: string) => {
      const num = Number.parseInt(code, 10);
      return Number.isFinite(num) ? String.fromCharCode(num) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const num = Number.parseInt(hex, 16);
      return Number.isFinite(num) ? String.fromCharCode(num) : "";
    });
}

function cleanCaptionFragment(raw: string): string {
  return decodeCaptionEntities(raw)
    .replace(/\u200b/g, "")
    .replace(/\r?\n/g, " ")
    .replace(/\s+/g, " ");
}

function isPureNoiseToken(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  return /^\[(?:music|applause|laughter|cheering|silence|inaudible|sound|♪|\s)*\]$/i.test(trimmed) ||
    /^[♪♫\s]+$/.test(trimmed);
}

/**
 * Groups raw timestamped words (from YouTube ASR json3 `tOffsetMs`) into clean, readable
 * sentence/phrase cues (~6–16 words or natural sentence/pause breaks) while keeping exact
 * word-level timestamps on every cue.
 */
function groupWordsIntoReadableCues(words: readonly TranscriptCueWord[]): TranscriptCue[] {
  if (words.length === 0) return [];

  const cues: TranscriptCue[] = [];
  let bucket: TranscriptCueWord[] = [];

  const flush = () => {
    if (bucket.length === 0) return;
    const first = bucket[0]!;
    const last = bucket[bucket.length - 1]!;
    const text = bucket.map((w) => w.w).join(" ").trim();
    if (text && !isPureNoiseToken(text)) {
      cues.push({
        start: Math.round(first.start * 1000) / 1000,
        end: Math.round(Math.max(first.start + 0.35, last.end) * 1000) / 1000,
        text,
        words: bucket.map((w) => ({
          w: w.w,
          start: Math.round(w.start * 1000) / 1000,
          end: Math.round(Math.max(w.start + 0.04, w.end) * 1000) / 1000,
        })),
      });
    }
    bucket = [];
  };

  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    const prev = bucket[bucket.length - 1];

    // Break on noticeable natural pause (> 1.1s silence) when current phrase already has >= 3 words
    if (prev && bucket.length >= 3 && word.start - prev.end >= 1.1) {
      flush();
    }

    bucket.push(word);

    const spanSec = word.end - bucket[0]!.start;
    const endsSentence = /[.!?]["']?$/.test(word.w);
    const endsClause = /[,;:—–]["']?$/.test(word.w);

    if (
      (endsSentence && bucket.length >= 4) ||
      (endsClause && bucket.length >= 10) ||
      bucket.length >= 15 ||
      (spanSec >= 6.5 && bucket.length >= 6)
    ) {
      flush();
    }
  }

  flush();
  return cues;
}

/**
 * Parses YouTube `fmt=json3` caption events into clean `TranscriptCue[]`.
 * Automatically detects whether the track includes word-level `tOffsetMs` offsets (ASR)
 * or line-level cues (manual captions) and formats both into smooth shadowing cues.
 */
export function parseYouTubeJson3Events(events: readonly Json3Event[]): TranscriptCue[] {
  if (!Array.isArray(events) || events.length === 0) return [];

  const hasWordOffsets = events.some(
    (ev) =>
      Array.isArray(ev.segs) &&
      ev.segs.length > 1 &&
      ev.segs.some((seg: Json3Segment) => typeof seg.tOffsetMs === "number" && seg.tOffsetMs > 0),
  );

  if (hasWordOffsets) {
    const rawWords: TranscriptCueWord[] = [];

    for (let eIdx = 0; eIdx < events.length; eIdx++) {
      const ev = events[eIdx]!;
      if (typeof ev.tStartMs !== "number" || !Array.isArray(ev.segs)) continue;

      const eventStartSec = Math.max(0, ev.tStartMs / 1000);
      const nextEventStartSec =
        eIdx + 1 < events.length && typeof events[eIdx + 1]?.tStartMs === "number"
          ? events[eIdx + 1]!.tStartMs! / 1000
          : null;
      const eventEndSec =
        typeof ev.dDurationMs === "number" && ev.dDurationMs > 0
          ? eventStartSec + ev.dDurationMs / 1000
          : nextEventStartSec ?? eventStartSec + 2.5;

      const segEntries: Array<{ text: string; startSec: number }> = [];
      for (const seg of ev.segs) {
        if (typeof seg.utf8 !== "string") continue;
        const cleaned = cleanCaptionFragment(seg.utf8).trim();
        if (!cleaned || isPureNoiseToken(cleaned)) continue;
        const offsetSec = typeof seg.tOffsetMs === "number" ? Math.max(0, seg.tOffsetMs / 1000) : 0;
        segEntries.push({ text: cleaned, startSec: eventStartSec + offsetSec });
      }

      for (let sIdx = 0; sIdx < segEntries.length; sIdx++) {
        const entry = segEntries[sIdx]!;
        const nextSegStart =
          sIdx + 1 < segEntries.length
            ? segEntries[sIdx + 1]!.startSec
            : Math.min(eventEndSec, nextEventStartSec ?? eventEndSec);
        const segEnd = Math.max(entry.startSec + 0.08, nextSegStart);

        const subWords = entry.text.split(/\s+/).filter(Boolean);
        if (subWords.length === 1) {
          rawWords.push({
            w: subWords[0]!,
            start: entry.startSec,
            end: segEnd,
          });
        } else if (subWords.length > 1) {
          const step = (segEnd - entry.startSec) / subWords.length;
          subWords.forEach((w, wIdx) => {
            const wStart = entry.startSec + wIdx * step;
            const wEnd = wIdx === subWords.length - 1 ? segEnd : entry.startSec + (wIdx + 1) * step;
            rawWords.push({ w, start: wStart, end: Math.max(wStart + 0.04, wEnd) });
          });
        }
      }
    }

    // Clamp overlapping word ends against subsequent word starts
    for (let i = 0; i < rawWords.length - 1; i++) {
      const curr = rawWords[i]!;
      const next = rawWords[i + 1]!;
      if (next.start < curr.start) {
        next.start = curr.start;
      }
      if (curr.end > next.start && next.start > curr.start + 0.04) {
        curr.end = next.start;
      }
      if (curr.end < curr.start + 0.04) {
        curr.end = curr.start + 0.04;
      }
    }

    return groupWordsIntoReadableCues(rawWords);
  }

  // Manual/line-level json3 captions (no per-word tOffsetMs)
  const rawCues: TranscriptCue[] = [];
  for (const ev of events) {
    if (typeof ev.tStartMs !== "number" || !Array.isArray(ev.segs)) continue;
    const text = cleanCaptionFragment(
      ev.segs.map((s: Json3Segment) => (typeof s.utf8 === "string" ? s.utf8 : "")).join(""),
    ).trim();
    if (!text || isPureNoiseToken(text)) continue;

    const start = Math.max(0, Math.round((ev.tStartMs / 1000) * 1000) / 1000);
    const durSec =
      typeof ev.dDurationMs === "number" && ev.dDurationMs > 0 ? ev.dDurationMs / 1000 : 2.5;
    const end = Math.round(Math.max(start + 0.35, start + durSec) * 1000) / 1000;
    rawCues.push({ start, end, text });
  }

  return normalizeManualCues(rawCues);
}

/**
 * Fallback parser for YouTube XML timedtext captions (`<text start="1.2" dur="3.4">...</text>`).
 */
export function parseYouTubeTimedTextXml(xml: string): TranscriptCue[] {
  if (!xml.trim()) return [];
  const cues: TranscriptCue[] = [];
  const regex = /<text\b([^>]*)>([\s\S]*?)<\/text>/gi;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(xml)) !== null) {
    const attrs = match[1] ?? "";
    const body = match[2] ?? "";
    const startMatch = /\bstart="([\d.]+)"/i.exec(attrs);
    const durMatch = /\bdur="([\d.]+)"/i.exec(attrs);
    if (!startMatch?.[1]) continue;

    const start = Number.parseFloat(startMatch[1]);
    const dur = durMatch?.[1] ? Number.parseFloat(durMatch[1]) : 2.5;
    const text = cleanCaptionFragment(body.replace(/<[^>]+>/g, "")).trim();
    if (!Number.isFinite(start) || !text || isPureNoiseToken(text)) continue;

    const safeDur = Number.isFinite(dur) && dur > 0 ? dur : 2.5;
    cues.push({
      start: Math.round(start * 1000) / 1000,
      end: Math.round(Math.max(start + 0.35, start + safeDur) * 1000) / 1000,
      text,
    });
  }

  return normalizeManualCues(cues);
}

/**
 * Merges tiny consecutive manual subtitle lines into cleaner shadowable lines
 * and removes accidental duplicate overlaps.
 */
function normalizeManualCues(rawCues: readonly TranscriptCue[]): TranscriptCue[] {
  if (rawCues.length === 0) return [];
  const result: TranscriptCue[] = [];

  for (const cue of rawCues) {
    const prev = result[result.length - 1];
    if (prev && prev.text.toLowerCase() === cue.text.toLowerCase() && cue.start - prev.start < 1) {
      continue;
    }

    // Clamp previous cue's end so cues don't overlap wildly
    if (prev && prev.end > cue.start && cue.start > prev.start + 0.25) {
      prev.end = cue.start;
    }

    // Merge very short trailing fragment (< 4 words) into previous cue if close & no sentence boundary
    if (
      prev &&
      !/[.!?]["']?$/.test(prev.text) &&
      cue.start - prev.end < 0.6 &&
      prev.text.split(/\s+/).length + cue.text.split(/\s+/).length <= 15 &&
      cue.end - prev.start <= 7.5
    ) {
      prev.text = `${prev.text} ${cue.text}`.replace(/\s+/g, " ").trim();
      prev.end = Math.max(prev.end, cue.end);
      continue;
    }

    result.push({ ...cue });
  }

  return result;
}

function selectBestCaptionTrack(tracks: readonly CaptionTrack[]): {
  track: CaptionTrack;
  source: "manual" | "auto";
  needsTranslateToEn: boolean;
} | null {
  const usable = tracks.filter((t) => typeof t.baseUrl === "string" && t.baseUrl.length > 0);
  if (usable.length === 0) return null;

  const isEnglish = (code?: string) => Boolean(code && /^en(?:[-_]|$)/i.test(code));

  // 1. Prefer manual English captions (exact human punctuation & timing)
  const manualEn = usable.find((t) => isEnglish(t.languageCode) && t.kind !== "asr");
  if (manualEn) {
    return { track: manualEn, source: "manual", needsTranslateToEn: false };
  }

  // 2. Auto-generated English captions (includes word-level tOffsetMs!)
  const autoEn = usable.find((t) => isEnglish(t.languageCode));
  if (autoEn) {
    return { track: autoEn, source: "auto", needsTranslateToEn: false };
  }

  // 3. Fallback: first translatable track auto-translated to English
  const translatable = usable.find((t) => t.isTranslatable);
  if (translatable) {
    return {
      track: translatable,
      source: translatable.kind === "asr" ? "auto" : "manual",
      needsTranslateToEn: true,
    };
  }

  return {
    track: usable[0]!,
    source: usable[0]!.kind === "asr" ? "auto" : "manual",
    needsTranslateToEn: false,
  };
}

function buildTrackUrl(baseUrl: string, fmt: "json3" | "srv1", translateToEn: boolean): string {
  const url = new URL(baseUrl);
  url.searchParams.set("fmt", fmt);
  if (translateToEn) {
    url.searchParams.set("tlang", "en");
  }
  return url.toString();
}

function extractBalancedJsonAfterMarker(html: string, marker: string): unknown | null {
  const idx = html.indexOf(marker);
  if (idx === -1) return null;

  const start = html.indexOf("{", idx + marker.length);
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < Math.min(html.length, start + 600_000); i++) {
    const ch = html[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === "{") {
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, i + 1)) as unknown;
        } catch {
          return null;
        }
      }
    }
  }

  return null;
}

interface PlayerResponseShape {
  videoDetails?: { lengthSeconds?: string };
  captions?: {
    playerCaptionsTracklistRenderer?: {
      captionTracks?: CaptionTrack[];
    };
  };
}

/**
 * Automatically fetches publicly exposed YouTube captions (and exact video duration)
 * via YouTube's InnerTube Android Player API with watch-page HTML fallback.
 * Never downloads video/audio media; playback stays 100% on the official YouTube IFrame Player API.
 */
export async function fetchYouTubeTranscript(youtubeId: string): Promise<YouTubeFetchedTranscript> {
  let watchHtml = "";
  let apiKey: string | null = null;

  try {
    const watchRes = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(youtubeId)}`, {
      headers: YOUTUBE_WATCH_HEADERS,
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (watchRes.ok) {
      watchHtml = await watchRes.text();
      const keyMatch = /"INNERTUBE_API_KEY"\s*:\s*"([^"]+)"/.exec(watchHtml);
      apiKey = keyMatch?.[1] ?? null;
    }
  } catch {
    return { cues: [], durationSeconds: 0, languageCode: null, source: "none" };
  }

  let playerData: PlayerResponseShape | null = null;

  // Strategy 1: InnerTube ANDROID client player API (bypasses web poToken restrictions cleanly)
  if (apiKey) {
    try {
      const playerRes = await fetch(
        `https://www.youtube.com/youtubei/v1/player?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "User-Agent": "com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip",
            "Accept-Language": "en-US,en;q=0.9",
          },
          body: JSON.stringify({
            context: { client: INNERTUBE_ANDROID_CLIENT },
            videoId: youtubeId,
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(10_000),
        },
      );
      if (playerRes.ok) {
        playerData = (await playerRes.json()) as PlayerResponseShape;
      }
    } catch {
      playerData = null;
    }
  }

  // Strategy 2: Embedded `ytInitialPlayerResponse` inside the watch page HTML
  if (!playerData?.captions?.playerCaptionsTracklistRenderer?.captionTracks?.length && watchHtml) {
    const embedded =
      (extractBalancedJsonAfterMarker(watchHtml, "var ytInitialPlayerResponse =") as
        | PlayerResponseShape
        | null) ??
      (extractBalancedJsonAfterMarker(watchHtml, "ytInitialPlayerResponse =") as
        | PlayerResponseShape
        | null);
    if (embedded) {
      playerData = embedded;
    }
  }

  const lengthSeconds = Number.parseInt(playerData?.videoDetails?.lengthSeconds ?? "0", 10);
  const durationSeconds =
    Number.isFinite(lengthSeconds) && lengthSeconds > 0 && lengthSeconds <= 14400
      ? lengthSeconds
      : 0;

  const captionTracks = playerData?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
  const chosen = selectBestCaptionTrack(captionTracks);

  if (!chosen?.track.baseUrl) {
    return { cues: [], durationSeconds, languageCode: null, source: "none" };
  }

  // Try fmt=json3 first (rich structured events + word-level tOffsetMs on auto-captions)
  try {
    const json3Url = buildTrackUrl(chosen.track.baseUrl, "json3", chosen.needsTranslateToEn);
    const json3Res = await fetch(json3Url, {
      headers: YOUTUBE_WATCH_HEADERS,
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (json3Res.ok) {
      const rawText = await json3Res.text();
      if (rawText.trim().startsWith("{")) {
        const json3 = JSON.parse(rawText) as { events?: Json3Event[] };
        const cues = parseYouTubeJson3Events(json3.events ?? []);
        if (cues.length > 0) {
          return {
            cues,
            durationSeconds,
            languageCode: chosen.track.languageCode ?? "en",
            source: chosen.source,
          };
        }
      }
    }
  } catch {
    // Fall through to XML fallback
  }

  // Fallback: XML timedtext (`fmt=srv1`)
  try {
    const xmlUrl = buildTrackUrl(chosen.track.baseUrl, "srv1", chosen.needsTranslateToEn);
    const xmlRes = await fetch(xmlUrl, {
      headers: YOUTUBE_WATCH_HEADERS,
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (xmlRes.ok) {
      const xmlText = await xmlRes.text();
      const cues = parseYouTubeTimedTextXml(xmlText);
      if (cues.length > 0) {
        return {
          cues,
          durationSeconds,
          languageCode: chosen.track.languageCode ?? "en",
          source: chosen.source,
        };
      }
    }
  } catch {
    // Return empty cues gracefully
  }

  return {
    cues: [],
    durationSeconds,
    languageCode: chosen.track.languageCode ?? null,
    source: "none",
  };
}
