import type { CampStatus } from "@/types/domain";

export type CampDayState = "done" | "partial" | "missed" | "today" | "rest" | "future";

export interface CampDayCell {
  dateKey: string;
  calendarIndex: number;
  practiceDayNumber: number | null;
  weekday: number;
  isPracticeDay: boolean;
  isToday: boolean;
  state: CampDayState;
}

export interface CampScheduleInput {
  start_date: string;
  end_date: string;
  num_days: number;
  practice_weekdays: number[];
  status: CampStatus;
}

export interface CampDayProgress {
  effectiveStatus: CampStatus;
  totalPracticeDays: number;
  calendarDaysSpan: number;
  currentDay: number;
  practiceDaysRemaining: number;
  startsInDays: number;
  isPracticeDayToday: boolean;
  isRestDayToday: boolean;
  completedDaysCount: number;
  completionPercent: number;
  elapsedPercent: number;
  dayLabel: string;
  ringSublabel: string;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const FULL_WEEKDAYS_PLURAL = [
  "Sundays",
  "Mondays",
  "Tuesdays",
  "Wednesdays",
  "Thursdays",
  "Fridays",
  "Saturdays",
] as const;

/**
 * Parses a "YYYY-MM-DD" calendar date key into a UTC Date at 00:00:00Z.
 * Throws if malformed or not a valid calendar date.
 */
export function parseDateKey(dateKey: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) {
    throw new Error(`Invalid date key: "${dateKey}"`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new Error(`Invalid calendar date: "${dateKey}"`);
  }
  return date;
}

/**
 * Formats a UTC Date as a "YYYY-MM-DD" calendar date key.
 */
export function formatDateKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Adds a signed integer number of calendar days to a "YYYY-MM-DD" key.
 */
export function addCalendarDays(dateKey: string, deltaDays: number): string {
  const base = parseDateKey(dateKey);
  const next = new Date(base.getTime() + Math.trunc(deltaDays) * MS_PER_DAY);
  return formatDateKey(next);
}

/**
 * Signed difference in calendar days: (toDateKey - fromDateKey).
 */
export function diffCalendarDays(fromDateKey: string, toDateKey: string): number {
  const a = parseDateKey(fromDateKey).getTime();
  const b = parseDateKey(toDateKey).getTime();
  return Math.round((b - a) / MS_PER_DAY);
}

/**
 * Returns the day of week (0 = Sunday .. 6 = Saturday) for a "YYYY-MM-DD" date key.
 */
export function getWeekdayOfDateKey(dateKey: string): number {
  return parseDateKey(dateKey).getUTCDay();
}

/**
 * Normalizes a practice_weekdays array into sorted, unique 0..6 values.
 * Falls back to all 7 days if empty.
 */
export function normalizePracticeWeekdays(weekdays?: readonly number[] | null): number[] {
  if (!weekdays || weekdays.length === 0) {
    return [0, 1, 2, 3, 4, 5, 6];
  }
  const cleaned = Array.from(
    new Set(weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)),
  ).sort((a, b) => a - b);
  return cleaned.length > 0 ? cleaned : [0, 1, 2, 3, 4, 5, 6];
}

/**
 * Counts scheduled practice days in the inclusive range [startDate, endDate].
 */
export function countPracticeDays(
  startDate: string,
  endDate: string,
  practiceWeekdays?: readonly number[] | null,
): number {
  const span = diffCalendarDays(startDate, endDate);
  if (span < 0) return 0;

  const weekdays = normalizePracticeWeekdays(practiceWeekdays);
  if (weekdays.length === 7) {
    return span + 1;
  }

  const weekdaySet = new Set(weekdays);
  const totalDays = span + 1;
  const fullWeeks = Math.floor(totalDays / 7);
  const remainder = totalDays % 7;

  let count = fullWeeks * weekdays.length;
  const startWeekday = getWeekdayOfDateKey(startDate);
  for (let i = 0; i < remainder; i++) {
    if (weekdaySet.has((startWeekday + i) % 7)) {
      count += 1;
    }
  }
  return count;
}

/**
 * Computes the end date given a start date, desired number of scheduled practice days,
 * and allowed practice weekdays.
 */
export function calculateEndDateFromDays(
  startDate: string,
  numDays: number,
  practiceWeekdays?: readonly number[] | null,
): string {
  const safeDays = Math.max(1, Math.min(365, Math.floor(numDays)));
  const weekdays = normalizePracticeWeekdays(practiceWeekdays);

  if (weekdays.length === 7) {
    return addCalendarDays(startDate, safeDays - 1);
  }

  const weekdaySet = new Set(weekdays);
  const startWeekday = getWeekdayOfDateKey(startDate);

  // Jump full weeks minus 1 to stay fast even for 365 days
  const fullWeeks = Math.max(0, Math.floor((safeDays - 1) / weekdays.length));
  let offset = fullWeeks * 7;
  let matched = fullWeeks * weekdays.length;

  while (matched < safeDays) {
    const wd = (startWeekday + (offset % 7)) % 7;
    if (weekdaySet.has(wd)) {
      matched += 1;
      if (matched === safeDays) {
        return addCalendarDays(startDate, offset);
      }
    }
    offset += 1;
  }

  return addCalendarDays(startDate, offset);
}

/**
 * Determines the initial stored status when creating a camp based on local today.
 */
export function getInitialCampStatus(
  startDate: string,
  endDate: string,
  localToday: string,
): "scheduled" | "active" | "completed" {
  if (localToday < startDate) return "scheduled";
  if (localToday > endDate) return "completed";
  return "active";
}

/**
 * Resolves the effective camp status from stored status + calendar dates in the user's timezone.
 * Respects terminal or manual statuses (draft, paused, completed, abandoned).
 */
export function resolveCampStatus(
  storedStatus: CampStatus,
  startDate: string,
  endDate: string,
  localToday: string,
): CampStatus {
  if (
    storedStatus === "draft" ||
    storedStatus === "paused" ||
    storedStatus === "completed" ||
    storedStatus === "abandoned"
  ) {
    return storedStatus;
  }
  return getInitialCampStatus(startDate, endDate, localToday);
}

/**
 * Computes "Day X of N", remaining days, rest-day state, and ring percentages.
 */
export function getCampDayProgress(
  camp: CampScheduleInput,
  localToday: string,
  completedDateKeys: readonly string[] = [],
): CampDayProgress {
  const weekdays = normalizePracticeWeekdays(camp.practice_weekdays);
  const weekdaySet = new Set(weekdays);
  const effectiveStatus = resolveCampStatus(
    camp.status,
    camp.start_date,
    camp.end_date,
    localToday,
  );

  const computedPracticeTotal = countPracticeDays(camp.start_date, camp.end_date, weekdays);
  const totalPracticeDays = Math.max(1, computedPracticeTotal || camp.num_days);
  const calendarDaysSpan = Math.max(1, diffCalendarDays(camp.start_date, camp.end_date) + 1);

  const isBeforeStart = localToday < camp.start_date;
  const isAfterEnd = localToday > camp.end_date;
  const startsInDays = isBeforeStart ? diffCalendarDays(localToday, camp.start_date) : 0;

  let currentDay = 0;
  if (isBeforeStart) {
    currentDay = 0;
  } else if (isAfterEnd) {
    currentDay = totalPracticeDays;
  } else {
    currentDay = Math.min(
      totalPracticeDays,
      countPracticeDays(camp.start_date, localToday, weekdays),
    );
  }

  const practiceDaysRemaining = Math.max(0, totalPracticeDays - currentDay);
  const isPracticeDayToday =
    !isBeforeStart && !isAfterEnd && weekdaySet.has(getWeekdayOfDateKey(localToday));
  const isRestDayToday = !isBeforeStart && !isAfterEnd && !isPracticeDayToday;

  const uniqueCompleted = new Set(
    completedDateKeys.filter(
      (dateKey) =>
        dateKey >= camp.start_date &&
        dateKey <= camp.end_date &&
        weekdaySet.has(getWeekdayOfDateKey(dateKey)),
    ),
  );
  const completedDaysCount = Math.min(totalPracticeDays, uniqueCompleted.size);
  const completionPercent = Math.round((completedDaysCount / totalPracticeDays) * 100);
  const elapsedPercent = Math.round((currentDay / totalPracticeDays) * 100);

  let dayLabel: string;
  let ringSublabel: string;
  if (isBeforeStart) {
    dayLabel = startsInDays === 1 ? "Starts tomorrow" : `Starts in ${startsInDays} days`;
    ringSublabel = startsInDays === 1 ? "Tomorrow" : `In ${startsInDays}d`;
  } else if (isAfterEnd || effectiveStatus === "completed") {
    dayLabel = `${totalPracticeDays} of ${totalPracticeDays} days`;
    ringSublabel = `${completedDaysCount} / ${totalPracticeDays} done`;
  } else if (currentDay === 0) {
    dayLabel = `Day 1 of ${totalPracticeDays}`;
    ringSublabel = `Rest day`;
  } else {
    dayLabel = `Day ${currentDay} of ${totalPracticeDays}`;
    ringSublabel = `Day ${currentDay} / ${totalPracticeDays}`;
  }

  return {
    effectiveStatus,
    totalPracticeDays,
    calendarDaysSpan,
    currentDay,
    practiceDaysRemaining,
    startsInDays,
    isPracticeDayToday,
    isRestDayToday,
    completedDaysCount,
    completionPercent,
    elapsedPercent,
    dayLabel,
    ringSublabel,
  };
}

/**
 * Builds every calendar cell from start_date through end_date for <DayGrid>.
 */
export function buildCampDayGrid(
  camp: CampScheduleInput,
  localToday: string,
  completionMap: Readonly<Record<string, "done" | "partial">> = {},
): CampDayCell[] {
  const weekdays = normalizePracticeWeekdays(camp.practice_weekdays);
  const weekdaySet = new Set(weekdays);
  const span = diffCalendarDays(camp.start_date, camp.end_date);
  if (span < 0) return [];

  const cells: CampDayCell[] = [];
  let practiceNumber = 0;

  for (let i = 0; i <= span; i++) {
    const dateKey = addCalendarDays(camp.start_date, i);
    const weekday = getWeekdayOfDateKey(dateKey);
    const isPracticeDay = weekdaySet.has(weekday);
    const isToday = dateKey === localToday;

    if (isPracticeDay) {
      practiceNumber += 1;
    }

    const recorded = completionMap[dateKey];
    let state: CampDayState;
    if (!isPracticeDay) {
      state = "rest";
    } else if (recorded === "done") {
      state = "done";
    } else if (recorded === "partial") {
      state = "partial";
    } else if (isToday) {
      state = "today";
    } else if (dateKey < localToday) {
      state = "missed";
    } else {
      state = "future";
    }

    cells.push({
      dateKey,
      calendarIndex: i + 1,
      practiceDayNumber: isPracticeDay ? practiceNumber : null,
      weekday,
      isPracticeDay,
      isToday,
      state,
    });
  }

  return cells;
}

/**
 * Formats a calendar date key like "23 Nov" or "23 Nov 2026" without timezone drift.
 */
export function formatDateKeyShort(dateKey: string, includeYear = false): string {
  const date = parseDateKey(dateKey);
  const day = date.getUTCDate();
  const month = SHORT_MONTHS[date.getUTCMonth()] ?? "";
  const year = date.getUTCFullYear();
  return includeYear ? `${day} ${month} ${year}` : `${day} ${month}`;
}

/**
 * Formats a camp date range cleanly, e.g. "23 Nov – 22 Dec 2026" or "20 Dec 2026 – 18 Jan 2027".
 */
export function formatDateRangeLabel(startDate: string, endDate: string): string {
  const start = parseDateKey(startDate);
  const end = parseDateKey(endDate);
  const sameYear = start.getUTCFullYear() === end.getUTCFullYear();
  if (startDate === endDate) {
    return formatDateKeyShort(startDate, true);
  }
  return `${formatDateKeyShort(startDate, !sameYear)} – ${formatDateKeyShort(endDate, true)}`;
}

/**
 * Formats a practice_weekdays array into a friendly label like "Every day", "Weekdays", or "Skip Fridays".
 */
export function formatWeekdaysSummary(practiceWeekdays?: readonly number[] | null): string {
  const normalized = normalizePracticeWeekdays(practiceWeekdays);
  if (normalized.length === 7) return "Every day";
  if (
    normalized.length === 5 &&
    normalized[0] === 1 &&
    normalized[1] === 2 &&
    normalized[2] === 3 &&
    normalized[3] === 4 &&
    normalized[4] === 5
  ) {
    return "Weekdays (Mon–Fri)";
  }
  if (normalized.length === 6) {
    const missing = [0, 1, 2, 3, 4, 5, 6].find((d) => !normalized.includes(d));
    if (missing !== undefined) {
      return `Skip ${FULL_WEEKDAYS_PLURAL[missing]}`;
    }
  }
  return normalized.map((d) => SHORT_WEEKDAYS[d]).join(", ");
}
