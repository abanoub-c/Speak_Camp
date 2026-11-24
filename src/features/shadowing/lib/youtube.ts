import type { TranscriptCue } from "@/types/domain";

const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

/**
 * Extracts a canonical 11-character YouTube video ID from any standard YouTube URL
 * (`watch?v=`, `youtu.be/`, `shorts/`, `embed/`, `live/`) or returns the ID if passed raw.
 */
export function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (YOUTUBE_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  let candidateUrl = trimmed;
  if (!/^https?:\/\//i.test(candidateUrl)) {
    candidateUrl = `https://${candidateUrl}`;
  }

  try {
    const parsed = new URL(candidateUrl);
    const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();

    if (host === "youtu.be") {
      const seg = parsed.pathname.split("/").filter(Boolean)[0];
      return seg && YOUTUBE_ID_REGEX.test(seg) ? seg : null;
    }

    if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com" ||
      host === "youtube-nocookie.com"
    ) {
      const vParam = parsed.searchParams.get("v");
      if (vParam && YOUTUBE_ID_REGEX.test(vParam)) {
        return vParam;
      }

      const segments = parsed.pathname.split("/").filter(Boolean);
      const prefix = segments[0];
      const maybeId = segments[1];
      if (
        (prefix === "shorts" || prefix === "embed" || prefix === "live" || prefix === "v") &&
        maybeId &&
        YOUTUBE_ID_REGEX.test(maybeId)
      ) {
        return maybeId;
      }
    }
  } catch {
    return null;
  }

  return null;
}

export function getYouTubeThumbnailUrl(youtubeId: string): string {
  return `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;
}

/**
 * Parses an ISO-8601 YouTube duration such as `PT4M13S` or `PT1H2M5S` into total seconds.
 */
export function parseIso8601Duration(iso: string): number {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i.exec(iso.trim());
  if (!match) return 0;
  const hours = Number.parseInt(match[1] ?? "0", 10);
  const minutes = Number.parseInt(match[2] ?? "0", 10);
  const seconds = Number.parseInt(match[3] ?? "0", 10);
  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * Formats seconds into `MM:SS` or `H:MM:SS` for timers, durations, and transcript cues.
 */
export function formatClockTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const rounded = Math.floor(seconds);
  const hrs = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function parseTimestampToSeconds(raw: string): number | null {
  const clean = raw.trim().replace(",", ".");
  const parts = clean.split(":");
  if (parts.length === 2) {
    const m = Number.parseInt(parts[0] ?? "", 10);
    const s = Number.parseFloat(parts[1] ?? "");
    if (Number.isFinite(m) && Number.isFinite(s) && m >= 0 && s >= 0) {
      return Math.round((m * 60 + s) * 100) / 100;
    }
  }
  if (parts.length === 3) {
    const h = Number.parseInt(parts[0] ?? "", 10);
    const m = Number.parseInt(parts[1] ?? "", 10);
    const s = Number.parseFloat(parts[2] ?? "");
    if (Number.isFinite(h) && Number.isFinite(m) && Number.isFinite(s) && h >= 0 && m >= 0 && s >= 0) {
      return Math.round((h * 3600 + m * 60 + s) * 100) / 100;
    }
  }
  return null;
}

const SRT_RANGE_REGEX =
  /^(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3}|\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3}|\d{1,2}:\d{2}[.,]\d{1,3})/;
const LINE_TIMESTAMP_REGEX = /^\[?(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\]?\s*[-–|:]?\s*(.+)$/;
const STANDALONE_TIMESTAMP_REGEX = /^\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?$/;

/**
 * Parses pasted transcripts in any of 4 user-friendly formats:
 * 1. SRT / WebVTT subtitle blocks (`00:00:01,000 --> 00:00:04,500`)
 * 2. Timestamped lines (`00:12 Hello everyone` or `[01:05] Let's get started`)
 * 3. YouTube copy-pasted transcript pairs (timestamp line followed by text line)
 * 4. Plain text prose (splits into sentences with estimated proportional timestamps)
 */
export function parseTranscriptText(raw: string, totalDurationSec = 0): TranscriptCue[] {
  const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!normalized) return [];

  // 1. SRT / WebVTT detection
  if (normalized.includes("-->")) {
    const blocks = normalized
      .replace(/^WEBVTT[^\n]*\n*/i, "")
      .split(/\n\s*\n+/);
    const cues: TranscriptCue[] = [];
    for (const block of blocks) {
      const lines = block
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      const rangeIdx = lines.findIndex((l) => SRT_RANGE_REGEX.test(l));
      if (rangeIdx === -1) continue;
      const match = SRT_RANGE_REGEX.exec(lines[rangeIdx]!);
      if (!match?.[1] || !match[2]) continue;
      const start = parseTimestampToSeconds(match[1]);
      const end = parseTimestampToSeconds(match[2]);
      const text = lines
        .slice(rangeIdx + 1)
        .join(" ")
        .replace(/<[^>]+>/g, "")
        .replace(/\s+/g, " ")
        .trim();
      if (start !== null && end !== null && text) {
        cues.push({ start, end: Math.max(start + 0.5, end), text });
      }
    }
    if (cues.length > 0) return cues;
  }

  const lines = normalized
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  // 2. YouTube transcript copy-paste (alternating standalone timestamp + text line)
  const standaloneCount = lines.filter((l) => STANDALONE_TIMESTAMP_REGEX.test(l)).length;
  if (standaloneCount >= 2 && standaloneCount >= Math.floor(lines.length / 3)) {
    const rawEntries: Array<{ start: number; text: string }> = [];
    let pendingStart: number | null = null;
    for (const line of lines) {
      const tsMatch = STANDALONE_TIMESTAMP_REGEX.exec(line);
      if (tsMatch?.[1]) {
        pendingStart = parseTimestampToSeconds(tsMatch[1]);
      } else if (pendingStart !== null) {
        rawEntries.push({ start: pendingStart, text: line });
        pendingStart = null;
      } else if (rawEntries.length > 0) {
        rawEntries[rawEntries.length - 1]!.text += ` ${line}`;
      }
    }
    if (rawEntries.length > 0) {
      return rawEntries.map((entry, idx) => {
        const next = rawEntries[idx + 1];
        const fallbackEnd =
          totalDurationSec > entry.start
            ? totalDurationSec
            : entry.start + Math.max(3, Math.ceil(entry.text.split(/\s+/).length / 2.2));
        return {
          start: entry.start,
          end: next ? Math.max(entry.start + 0.5, next.start) : fallbackEnd,
          text: entry.text.trim(),
        };
      });
    }
  }

  // 3. Inline timestamped lines (`00:12 Text here` or `[1:05] Text here`)
  const inlineEntries: Array<{ start: number; text: string }> = [];
  for (const line of lines) {
    const match = LINE_TIMESTAMP_REGEX.exec(line);
    if (match?.[1] && match[2]) {
      const start = parseTimestampToSeconds(match[1]);
      if (start !== null) {
        inlineEntries.push({ start, text: match[2].trim() });
      }
    }
  }
  if (inlineEntries.length >= Math.max(1, Math.floor(lines.length * 0.5))) {
    return inlineEntries.map((entry, idx) => {
      const next = inlineEntries[idx + 1];
      const fallbackEnd =
        totalDurationSec > entry.start
          ? totalDurationSec
          : entry.start + Math.max(3, Math.ceil(entry.text.split(/\s+/).length / 2.2));
      return {
        start: entry.start,
        end: next ? Math.max(entry.start + 0.5, next.start) : fallbackEnd,
        text: entry.text,
      };
    });
  }

  // 4. Plain text prose: split by line or sentence and estimate timings proportionally.
  const chunks =
    lines.length >= 2
      ? lines
      : normalized
          .split(/(?<=[.!?])\s+/)
          .map((s) => s.trim())
          .filter(Boolean);

  const wordCounts = chunks.map((c) => Math.max(1, c.split(/\s+/).filter(Boolean).length));
  const totalWords = wordCounts.reduce((a, b) => a + b, 0);
  // Default ~135 WPM (2.25 words/sec) if video duration is unknown.
  const effectiveDuration =
    totalDurationSec > 0 ? totalDurationSec : Math.max(10, Math.round(totalWords / 2.25));

  let cursor = 0;
  return chunks.map((text, idx) => {
    const share = (wordCounts[idx]! / totalWords) * effectiveDuration;
    const start = Math.round(cursor * 100) / 100;
    cursor += share;
    const end =
      idx === chunks.length - 1
        ? Math.round(effectiveDuration * 100) / 100
        : Math.round(cursor * 100) / 100;
    return {
      start,
      end: Math.max(start + 0.5, end),
      text,
    };
  });
}

/**
 * Formats stored TranscriptCues back into readable `[MM:SS] text` lines for editing.
 */
export function formatTranscriptForEditor(cues: readonly TranscriptCue[]): string {
  return cues.map((cue) => `[${formatClockTime(cue.start)}] ${cue.text}`).join("\n");
}

/**
 * Finds the active transcript cue index for a given playback time in seconds.
 */
export function findActiveCueIndex(cues: readonly TranscriptCue[], currentTimeSec: number): number {
  if (cues.length === 0) return -1;
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i]!;
    if (currentTimeSec >= cue.start && currentTimeSec < cue.end) {
      return i;
    }
  }
  // Fallback: last cue whose start <= currentTimeSec
  for (let i = cues.length - 1; i >= 0; i--) {
    if (currentTimeSec >= cues[i]!.start) {
      return i;
    }
  }
  return 0;
}

/**
 * Flattens transcript cues into a single reference transcript string for shadowing alignment.
 */
export function joinTranscriptCues(cues: readonly TranscriptCue[]): string {
  return cues
    .map((c) => c.text.trim())
    .filter(Boolean)
    .join(" ");
}
