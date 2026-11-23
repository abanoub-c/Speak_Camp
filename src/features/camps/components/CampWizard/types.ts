import { calculateEndDateFromDays } from "@/lib/date/camp-days";
import { formatTimeForInput } from "@/features/profile/schemas";
import type {
  CampColorKey,
  CampWithDetails,
  CefrLevel,
  GoalDirection,
  RepeatTalkSettings,
  ShadowingSettings,
} from "@/types/domain";
import {
  getDefaultRepeatTalkSettings,
  getDefaultShadowingSettings,
  METRIC_DEFINITION_MAP,
  type TrackableMetricKey,
} from "../../constants";
import type { CreateCampInput } from "../../schemas";

export interface WizardGoalDraft {
  metricKey: TrackableMetricKey;
  enabled: boolean;
  target: string; // empty string = track without numeric target
  direction: GoalDirection;
}

export interface CampWizardDraft {
  name: string;
  emoji: string;
  color: CampColorKey;
  description: string;
  startDate: string;
  endDate: string;
  numDays: number;
  practiceWeekdays: number[];
  reminderTime: string;
  enableShadowing: boolean;
  enableRepeatTalk: boolean;
  shadowing: ShadowingSettings;
  repeatTalk: RepeatTalkSettings;
  goals: Record<TrackableMetricKey, WizardGoalDraft>;
}

const DEFAULT_ENABLED_CORE_METRICS: ReadonlyArray<{
  key: TrackableMetricKey;
  withTarget: boolean;
}> = [
  { key: "wpm", withTarget: true },
  { key: "long_pauses_per_min", withTarget: true },
  { key: "fillers_per_min", withTarget: true },
  { key: "comfort", withTarget: true },
  { key: "grammar_score", withTarget: false },
  { key: "pron_score", withTarget: false },
  { key: "structure_score", withTarget: false },
];

export function buildEmptyGoalsMap(): Record<TrackableMetricKey, WizardGoalDraft> {
  const result = {} as Record<TrackableMetricKey, WizardGoalDraft>;
  for (const key of Object.keys(METRIC_DEFINITION_MAP) as TrackableMetricKey[]) {
    const def = METRIC_DEFINITION_MAP[key];
    result[key] = {
      metricKey: key,
      enabled: false,
      target: "",
      direction: def.direction,
    };
  }
  return result;
}

export function createInitialWizardDraft(options: {
  localToday: string;
  defaultCefrLevel: CefrLevel;
  defaultReminderTime: string | null;
}): CampWizardDraft {
  const startDate = options.localToday;
  const practiceWeekdays = [0, 1, 2, 3, 4, 5, 6];
  const numDays = 30;
  const endDate = calculateEndDateFromDays(startDate, numDays, practiceWeekdays);

  const goals = buildEmptyGoalsMap();
  for (const preset of DEFAULT_ENABLED_CORE_METRICS) {
    const def = METRIC_DEFINITION_MAP[preset.key];
    goals[preset.key] = {
      metricKey: preset.key,
      enabled: true,
      target: preset.withTarget ? String(def.defaultTarget) : "",
      direction: def.direction,
    };
  }

  return {
    name: "",
    emoji: "⛺",
    color: "ember",
    description: "",
    startDate,
    endDate,
    numDays,
    practiceWeekdays,
    reminderTime: formatTimeForInput(options.defaultReminderTime),
    enableShadowing: true,
    enableRepeatTalk: true,
    shadowing: getDefaultShadowingSettings(options.defaultCefrLevel),
    repeatTalk: getDefaultRepeatTalkSettings(),
    goals,
  };
}

export function campToWizardDraft(
  camp: CampWithDetails,
  defaultCefrLevel: CefrLevel,
): CampWizardDraft {
  const shadowingEx = camp.exercises.find((e) => e.exercise_type === "shadowing");
  const repeatTalkEx = camp.exercises.find((e) => e.exercise_type === "repeat_talk");

  const goals = buildEmptyGoalsMap();
  for (const g of camp.goals) {
    if (g.metric_key in goals) {
      const key = g.metric_key as TrackableMetricKey;
      goals[key] = {
        metricKey: key,
        enabled: true,
        target: g.target !== null ? String(g.target) : "",
        direction: g.direction,
      };
    }
  }

  return {
    name: camp.name,
    emoji: camp.emoji,
    color: camp.color,
    description: camp.description,
    startDate: camp.start_date,
    endDate: camp.end_date,
    numDays: camp.num_days,
    practiceWeekdays: camp.practice_weekdays,
    reminderTime: formatTimeForInput(camp.reminder_time),
    enableShadowing: Boolean(shadowingEx),
    enableRepeatTalk: Boolean(repeatTalkEx),
    shadowing:
      shadowingEx && shadowingEx.exercise_type === "shadowing"
        ? { ...shadowingEx.settings }
        : getDefaultShadowingSettings(defaultCefrLevel),
    repeatTalk:
      repeatTalkEx && repeatTalkEx.exercise_type === "repeat_talk"
        ? { ...repeatTalkEx.settings }
        : getDefaultRepeatTalkSettings(),
    goals,
  };
}

export function wizardDraftToPayload(draft: CampWizardDraft): CreateCampInput {
  const exercises: CreateCampInput["exercises"] = [];
  if (draft.enableShadowing) {
    exercises.push({
      exerciseType: "shadowing",
      settings: draft.shadowing,
    });
  }
  if (draft.enableRepeatTalk) {
    exercises.push({
      exerciseType: "repeat_talk",
      settings: draft.repeatTalk,
    });
  }

  const goals: CreateCampInput["goals"] = Object.values(draft.goals)
    .filter((g) => g.enabled)
    .map((g) => {
      const trimmed = g.target.trim();
      const parsedNum = trimmed === "" ? null : Number(trimmed);
      return {
        metricKey: g.metricKey,
        target: parsedNum !== null && Number.isFinite(parsedNum) ? parsedNum : null,
        direction: g.direction,
      };
    });

  return {
    name: draft.name,
    emoji: draft.emoji,
    color: draft.color,
    description: draft.description,
    startDate: draft.startDate,
    endDate: draft.endDate,
    numDays: draft.numDays,
    practiceWeekdays: draft.practiceWeekdays,
    reminderTime: draft.reminderTime || null,
    exercises,
    goals,
  };
}
