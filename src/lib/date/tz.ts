import { formatDistanceStrict, isValid, parseISO } from "date-fns";
import { formatInTimeZone, toZonedTime } from "date-fns-tz";

export type TimeOfDayGreeting = "Good morning" | "Good afternoon" | "Good evening";

export const FALLBACK_TIMEZONES = [
  "UTC",
  "Africa/Cairo",
  "Africa/Casablanca",
  "Africa/Johannesburg",
  "Africa/Lagos",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Mexico_City",
  "America/New_York",
  "America/Sao_Paulo",
  "America/Toronto",
  "Asia/Bangkok",
  "Asia/Dubai",
  "Asia/Hong_Kong",
  "Asia/Jakarta",
  "Asia/Kolkata",
  "Asia/Riyadh",
  "Asia/Seoul",
  "Asia/Shanghai",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Melbourne",
  "Australia/Sydney",
  "Europe/Amsterdam",
  "Europe/Berlin",
  "Europe/Istanbul",
  "Europe/London",
  "Europe/Madrid",
  "Europe/Paris",
  "Europe/Rome",
  "Pacific/Auckland",
] as const;

/**
 * Checks whether an IANA timezone string is valid in the current runtime.
 */
export function isValidTimezone(tz: string): boolean {
  const trimmed = tz.trim();
  if (!trimmed) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns the validated timezone or falls back to "UTC".
 */
export function resolveTimezone(tz?: string | null): string {
  if (!tz) return "UTC";
  const trimmed = tz.trim();
  return isValidTimezone(trimmed) ? trimmed : "UTC";
}

/**
 * Returns the user's local calendar date as "YYYY-MM-DD".
 */
export function getLocalToday(tz?: string | null, now: Date = new Date()): string {
  const safeTz = resolveTimezone(tz);
  return formatInTimeZone(now, safeTz, "yyyy-MM-dd");
}

/**
 * Returns the current hour (0-23) in the user's timezone.
 */
export function getLocalHour(tz?: string | null, now: Date = new Date()): number {
  const safeTz = resolveTimezone(tz);
  const zoned = toZonedTime(now, safeTz);
  return zoned.getHours();
}

/**
 * Maps an hour (0-23) to a friendly time-of-day greeting.
 * 00-11 -> Good morning, 12-17 -> Good afternoon, 18-23 -> Good evening.
 */
export function getGreetingByHour(hour: number): TimeOfDayGreeting {
  const normalized = ((Math.floor(hour) % 24) + 24) % 24;
  if (normalized < 12) return "Good morning";
  if (normalized < 18) return "Good afternoon";
  return "Good evening";
}

/**
 * Formats a personalized greeting in the user's local timezone, e.g. "Good evening, Abanob".
 */
export function getLocalGreeting(
  tz?: string | null,
  displayName?: string | null,
  now: Date = new Date(),
): string {
  const greeting = getGreetingByHour(getLocalHour(tz, now));
  const cleanName = displayName?.trim() || "Camper";
  return `${greeting}, ${cleanName}`;
}

/**
 * Formats the full local date for the top bar, e.g. "Monday, 23 November 2026".
 */
export function formatLocalFullDate(tz?: string | null, now: Date = new Date()): string {
  const safeTz = resolveTimezone(tz);
  return formatInTimeZone(now, safeTz, "EEEE, d MMMM yyyy");
}

/**
 * Formats a short date in the user's timezone, e.g. "23 Nov" or "23 Nov 2026".
 */
export function formatLocalShortDate(
  input: Date | string,
  tz?: string | null,
  includeYear = false,
): string {
  const date = typeof input === "string" ? parseISO(input) : input;
  if (!isValid(date)) return "";
  const safeTz = resolveTimezone(tz);
  return formatInTimeZone(date, safeTz, includeYear ? "d MMM yyyy" : "d MMM");
}

/**
 * Formats a local time string like "08:40".
 */
export function formatLocalTime(input: Date | string, tz?: string | null): string {
  const date = typeof input === "string" ? parseISO(input) : input;
  if (!isValid(date)) return "";
  const safeTz = resolveTimezone(tz);
  return formatInTimeZone(date, safeTz, "HH:mm");
}

/**
 * Formats relative time for history entries, e.g. "just now", "2 hours ago", "yesterday".
 */
export function formatRelativeTime(
  input: Date | string,
  now: Date = new Date(),
): string {
  const date = typeof input === "string" ? parseISO(input) : input;
  if (!isValid(date)) return "";

  const diffMs = now.getTime() - date.getTime();
  const absSeconds = Math.abs(diffMs) / 1000;

  if (absSeconds < 45) {
    return "just now";
  }

  // Friendly "yesterday" for 24h-48h ago
  if (diffMs >= 24 * 60 * 60 * 1000 && diffMs < 48 * 60 * 60 * 1000) {
    return "yesterday";
  }

  return formatDistanceStrict(date, now, { addSuffix: true });
}

/**
 * Returns a sorted list of supported IANA timezones, with a reliable fallback list.
 */
export function getSupportedTimezones(): string[] {
  if (typeof Intl !== "undefined" && typeof Intl.supportedValuesOf === "function") {
    try {
      const supported = Intl.supportedValuesOf("timeZone");
      if (supported.length > 0) {
        return supported.includes("UTC") ? supported : ["UTC", ...supported];
      }
    } catch {
      // Fallback below
    }
  }
  return [...FALLBACK_TIMEZONES];
}

/**
 * Auto-detects the browser's IANA timezone, falling back to "UTC".
 */
export function detectBrowserTimezone(): string {
  try {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return resolveTimezone(detected);
  } catch {
    return "UTC";
  }
}
