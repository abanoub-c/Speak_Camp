import { diffCalendarDays } from "@/lib/date/camp-days";
import type { Quote } from "@/types/domain";

export const FALLBACK_QUOTES: readonly Quote[] = [
  {
    id: "fallback-1",
    text: "The more you speak, the less you fear speaking. Every word you say today is a step up the mountain.",
    author: "SpeakCamp",
  },
  {
    id: "fallback-2",
    text: "Fluency is not about perfection. It is about flow.",
    author: "SpeakCamp",
  },
  {
    id: "fallback-3",
    text: "A different language is a different vision of life.",
    author: "Federico Fellini",
  },
  {
    id: "fallback-4",
    text: "Mistakes are proof that you are trying.",
    author: "Unknown",
  },
  {
    id: "fallback-5",
    text: "Small daily improvements over time lead to stunning results.",
    author: "Robin Sharma",
  },
  {
    id: "fallback-6",
    text: "Do not wait until you feel ready to speak. Speaking is how you get ready.",
    author: "SpeakCamp",
  },
  {
    id: "fallback-7",
    text: "Consistency beats intensity. Ten minutes every day outruns two hours once a month.",
    author: "SpeakCamp",
  },
  {
    id: "fallback-8",
    text: "Action cures fear. Press record, take a breath, and start talking.",
    author: "SpeakCamp",
  },
];

const EPOCH_ANCHOR = "2026-01-01";

/**
 * Deterministically picks a quote index from a YYYY-MM-DD local date key.
 * Uses calendar-day offset from an anchor so consecutive days never repeat back-to-back.
 */
export function pickDailyQuoteIndex(localToday: string, totalCount: number): number {
  if (totalCount <= 1) return 0;
  try {
    const offset = diffCalendarDays(EPOCH_ANCHOR, localToday);
    return ((offset % totalCount) + totalCount) % totalCount;
  } catch {
    return 0;
  }
}

/**
 * Cycles to the next quote index cleanly when the user clicks "New quote".
 */
export function getNextQuoteIndex(currentIndex: number, totalCount: number): number {
  if (totalCount <= 1) return 0;
  return (((currentIndex + 1) % totalCount) + totalCount) % totalCount;
}

/**
 * Resolves today's quote list (falling back to built-in quotes if DB is empty)
 * and the initial index for the user's local date.
 */
export function resolveDailyQuotes(
  dbQuotes: readonly Quote[],
  localToday: string,
): { quotes: readonly Quote[]; initialIndex: number } {
  const quotes = dbQuotes.length > 0 ? dbQuotes : FALLBACK_QUOTES;
  const initialIndex = pickDailyQuoteIndex(localToday, quotes.length);
  return { quotes, initialIndex };
}
