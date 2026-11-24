import {
  addCalendarDays,
  formatDateKeyShort,
  getWeekdayOfDateKey,
  parseDateKey,
} from "@/lib/date/camp-days";

export interface DailyPracticeTotal {
  minutes: number;
  sessions: number;
}

export interface HeatmapDayCell {
  dateKey: string;
  minutes: number;
  sessions: number;
  level: 0 | 1 | 2 | 3 | 4;
  isFuture: boolean;
  isToday: boolean;
  /** Monday = 0 .. Sunday = 6 */
  rowIndex: number;
  formattedDate: string;
}

export interface HeatmapMonthLabel {
  weekIndex: number;
  label: string;
}

export interface HeatmapCalendarData {
  weeks: HeatmapDayCell[][];
  monthLabels: HeatmapMonthLabel[];
  activeDays: number;
  totalMinutes: number;
  totalSessions: number;
  startDateKey: string;
  endDateKey: string;
}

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

/**
 * Maps daily practice minutes against the user's daily goal to a 0..4 heatmap intensity bucket.
 */
export function getHeatmapIntensityLevel(
  minutes: number,
  dailyGoalMinutes: number,
): 0 | 1 | 2 | 3 | 4 {
  if (!Number.isFinite(minutes) || minutes <= 0) return 0;
  const safeGoal = Math.max(5, Math.round(dailyGoalMinutes || 15));
  const lightThreshold = Math.max(3, Math.round(safeGoal * 0.5));

  if (minutes < lightThreshold) return 1;
  if (minutes < safeGoal) return 2;
  if (minutes < safeGoal * 2) return 3;
  return 4;
}

/**
 * Builds a GitHub-style Monday-through-Sunday weekly grid covering the past `numWeeks` weeks
 * ending on the week containing `localToday`.
 */
export function buildHeatmapCalendar(input: {
  dailyTotals: Readonly<Record<string, DailyPracticeTotal>>;
  localToday: string;
  dailyGoalMinutes?: number;
  numWeeks?: number;
}): HeatmapCalendarData {
  const numWeeks = Math.max(4, Math.min(53, Math.floor(input.numWeeks ?? 52)));
  const dailyGoalMinutes = Math.max(5, Math.round(input.dailyGoalMinutes ?? 15));
  const { dailyTotals, localToday } = input;

  // Convert JS weekday (0=Sun..6=Sat) to Monday-first index (0=Mon..6=Sun).
  const todayMonIndex = (getWeekdayOfDateKey(localToday) + 6) % 7;
  const currentWeekMonday = addCalendarDays(localToday, -todayMonIndex);
  const startDateKey = addCalendarDays(currentWeekMonday, -(numWeeks - 1) * 7);
  const endDateKey = addCalendarDays(currentWeekMonday, 6);

  const weeks: HeatmapDayCell[][] = [];
  const monthLabels: HeatmapMonthLabel[] = [];
  let lastLabeledMonth = -1;
  let lastLabeledWeek = -10;

  let activeDays = 0;
  let totalMinutes = 0;
  let totalSessions = 0;

  for (let w = 0; w < numWeeks; w++) {
    const column: HeatmapDayCell[] = [];
    const weekStartKey = addCalendarDays(startDateKey, w * 7);
    const weekStartDate = parseDateKey(weekStartKey);
    const weekMonth = weekStartDate.getUTCMonth();

    // Place a month label on the first week where a new month appears (avoiding cramped overlap).
    if (weekMonth !== lastLabeledMonth) {
      if (w - lastLabeledWeek >= 3 || w === 0) {
        monthLabels.push({ weekIndex: w, label: SHORT_MONTHS[weekMonth] ?? "" });
        lastLabeledWeek = w;
      }
      lastLabeledMonth = weekMonth;
    }

    for (let r = 0; r < 7; r++) {
      const dateKey = addCalendarDays(weekStartKey, r);
      const isFuture = dateKey > localToday;
      const isToday = dateKey === localToday;
      const entry = isFuture ? undefined : dailyTotals[dateKey];
      const minutes = entry ? Math.max(0, Math.round(entry.minutes)) : 0;
      const sessions = entry ? Math.max(0, Math.round(entry.sessions)) : 0;
      const level = isFuture ? 0 : getHeatmapIntensityLevel(minutes, dailyGoalMinutes);

      if (!isFuture && (minutes > 0 || sessions > 0)) {
        activeDays += 1;
        totalMinutes += minutes;
        totalSessions += sessions;
      }

      const weekdayName = SHORT_WEEKDAYS[getWeekdayOfDateKey(dateKey)] ?? "";
      const formattedDate = `${weekdayName}, ${formatDateKeyShort(dateKey, true)}`;

      column.push({
        dateKey,
        minutes,
        sessions,
        level,
        isFuture,
        isToday,
        rowIndex: r,
        formattedDate,
      });
    }

    weeks.push(column);
  }

  return {
    weeks,
    monthLabels,
    activeDays,
    totalMinutes,
    totalSessions,
    startDateKey,
    endDateKey,
  };
}
