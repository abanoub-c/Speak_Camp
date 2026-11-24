"use server";

import { revalidatePath } from "next/cache";
import { normalizeTimeForDb } from "@/features/profile/schemas";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import type { NotificationPrefs } from "@/types/domain";
import {
  notificationIdSchema,
  notificationPrefsInputSchema,
  type NotificationPrefsFormInput,
} from "./schemas";

export type NotificationActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string };

async function getAuthenticatedUserId() {
  if (!isSupabaseConfigured()) {
    return { supabase: null, userId: null, error: "Supabase is not configured." };
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { supabase: null, userId: null, error: "You must be signed in." };
  }

  return { supabase, userId: user.id, error: null };
}

export async function markNotificationRead(
  notificationId: string,
  read = true,
): Promise<NotificationActionResult<{ readAt: string | null }>> {
  const parsed = notificationIdSchema.safeParse({ notificationId });
  if (!parsed.success) {
    return { ok: false, error: "Invalid notification." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedUserId();
  if (!supabase || !userId) {
    return { ok: false, error: authError ?? "Not signed in." };
  }

  const readAt = read ? new Date().toISOString() : null;
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: readAt })
    .eq("id", parsed.data.notificationId)
    .eq("user_id", userId);

  if (error) {
    return { ok: false, error: error.message || "Could not update notification." };
  }

  revalidatePath("/notifications");
  revalidatePath("/", "layout");
  return { ok: true, data: { readAt } };
}

export async function markAllNotificationsRead(): Promise<
  NotificationActionResult<{ markedAt: string }>
> {
  const { supabase, userId, error: authError } = await getAuthenticatedUserId();
  if (!supabase || !userId) {
    return { ok: false, error: authError ?? "Not signed in." };
  }

  const markedAt = new Date().toISOString();
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: markedAt })
    .eq("user_id", userId)
    .is("read_at", null);

  if (error) {
    return { ok: false, error: error.message || "Could not mark all notifications as read." };
  }

  revalidatePath("/notifications");
  revalidatePath("/", "layout");
  return { ok: true, data: { markedAt } };
}

export async function deleteNotification(
  notificationId: string,
): Promise<NotificationActionResult<undefined>> {
  const parsed = notificationIdSchema.safeParse({ notificationId });
  if (!parsed.success) {
    return { ok: false, error: "Invalid notification." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedUserId();
  if (!supabase || !userId) {
    return { ok: false, error: authError ?? "Not signed in." };
  }

  const { error } = await supabase
    .from("notifications")
    .delete()
    .eq("id", parsed.data.notificationId)
    .eq("user_id", userId);

  if (error) {
    return { ok: false, error: error.message || "Could not delete notification." };
  }

  revalidatePath("/notifications");
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

export async function clearReadNotifications(): Promise<
  NotificationActionResult<undefined>
> {
  const { supabase, userId, error: authError } = await getAuthenticatedUserId();
  if (!supabase || !userId) {
    return { ok: false, error: authError ?? "Not signed in." };
  }

  const { error } = await supabase
    .from("notifications")
    .delete()
    .eq("user_id", userId)
    .not("read_at", "is", null);

  if (error) {
    return { ok: false, error: error.message || "Could not clear read notifications." };
  }

  revalidatePath("/notifications");
  return { ok: true, data: undefined };
}

export async function updateNotificationPreferences(
  rawInput: NotificationPrefsFormInput,
): Promise<
  NotificationActionResult<{
    prefs: NotificationPrefs;
    reminderTime: string | null;
  }>
> {
  const parsed = notificationPrefsInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check your notification preferences.",
    };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedUserId();
  if (!supabase || !userId) {
    return { ok: false, error: authError ?? "Not signed in." };
  }

  const quietEnabled =
    parsed.data.quiet_hours_enabled ??
    Boolean(parsed.data.quiet_hours_start && parsed.data.quiet_hours_end);

  const prefs: NotificationPrefs = {
    daily_reminder: parsed.data.daily_reminder,
    streak_at_risk: parsed.data.streak_at_risk,
    camp_events: parsed.data.camp_events,
    goal_achieved: parsed.data.goal_achieved,
    level_up: parsed.data.level_up,
    personal_best: parsed.data.personal_best,
    weekly_summary: parsed.data.weekly_summary,
    quiet_hours_start: quietEnabled ? parsed.data.quiet_hours_start : null,
    quiet_hours_end: quietEnabled ? parsed.data.quiet_hours_end : null,
  };

  const normalizedReminder = normalizeTimeForDb(parsed.data.reminder_time);

  const { error } = await supabase
    .from("profiles")
    .update({
      notification_prefs: prefs as unknown as Json,
      reminder_time: normalizedReminder,
    })
    .eq("id", userId);

  if (error) {
    return { ok: false, error: error.message || "Could not save notification preferences." };
  }

  revalidatePath("/notifications");
  revalidatePath("/profile");
  return {
    ok: true,
    data: {
      prefs,
      reminderTime: normalizedReminder,
    },
  };
}
