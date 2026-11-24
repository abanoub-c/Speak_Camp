import { REPEAT_TALK_PATTERN_PRESETS } from "@/features/camps/constants";

export const CATEGORY_ICON_CHOICES = [
  "💬",
  "✈️",
  "💼",
  "🎯",
  "🚀",
  "🧠",
  "🎨",
  "📚",
  "🍜",
  "💻",
  "🏃",
  "🎬",
  "⚖️",
  "🌍",
  "🎙️",
  "🔥",
] as const;

export function patternsEqual(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((v, i) => Math.abs(v - (b[i] ?? 0)) < 0.001);
}

export function findMatchingPatternPreset(pattern: readonly number[]) {
  return REPEAT_TALK_PATTERN_PRESETS.find((preset) => patternsEqual(preset.pattern, pattern)) ?? null;
}

export function formatPatternSlash(pattern: readonly number[]): string {
  return pattern.map((n) => (Number.isInteger(n) ? String(n) : String(n))).join(" / ");
}

export function getPatternTotalMinutes(pattern: readonly number[]): number {
  return Math.round(pattern.reduce((sum, m) => sum + m, 0) * 10) / 10;
}

export function patternMinutesToSeconds(minutes: number): number {
  return Math.max(10, Math.round(minutes * 60));
}

export function clampCustomRoundMinutes(value: number): number {
  if (!Number.isFinite(value)) return 1;
  const rounded = Math.round(value * 2) / 2;
  return Math.max(0.5, Math.min(15, rounded));
}
