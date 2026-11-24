import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import {
  NOTIFICATION_TYPES,
  type NotificationRecord,
  type NotificationType,
  type PushSubscriptionSummary,
} from "@/types/domain";
import { getVapidPublicKey, isWebPushConfigured } from "./push";

function toNotificationType(value: string): NotificationType {
  return (NOTIFICATION_TYPES as readonly string[]).includes(value)
    ? (value as NotificationType)
    : "daily_reminder";
}

export interface NotificationsPageData {
  notifications: NotificationRecord[];
  unreadCount: number;
  subscriptions: PushSubscriptionSummary[];
  webPushConfigured: boolean;
  vapidPublicKey: string | null;
  migrationMissing: boolean;
}

export async function getNotificationsPageData(
  userId: string,
  limit = 60,
): Promise<NotificationsPageData> {
  const webPushConfigured = isWebPushConfigured();
  const vapidPublicKey = getVapidPublicKey();

  if (!isSupabaseConfigured()) {
    return {
      notifications: [],
      unreadCount: 0,
      subscriptions: [],
      webPushConfigured,
      vapidPublicKey,
      migrationMissing: false,
    };
  }

  const supabase = await createClient();

  const [notifRes, unreadRes, subsRes] = await Promise.all([
    supabase
      .from("notifications")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(limit),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .is("read_at", null),
    supabase
      .from("push_subscriptions")
      .select("id, endpoint, user_agent, last_used_at, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
  ]);

  const migrationMissing =
    notifRes.error?.code === "42P01" ||
    subsRes.error?.code === "42P01" ||
    Boolean(notifRes.error?.message?.includes("does not exist"));

  const notifications: NotificationRecord[] = (notifRes.data ?? []).map((row) => ({
    id: row.id,
    user_id: row.user_id,
    type: toNotificationType(row.type),
    title: row.title,
    body: row.body,
    link: row.link,
    metadata:
      row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
        ? (row.metadata as Record<string, unknown>)
        : {},
    dedupe_key: row.dedupe_key,
    read_at: row.read_at,
    created_at: row.created_at,
  }));

  const subscriptions: PushSubscriptionSummary[] = (subsRes.data ?? []).map((row) => ({
    id: row.id,
    endpoint: row.endpoint,
    user_agent: row.user_agent,
    last_used_at: row.last_used_at,
    created_at: row.created_at,
  }));

  return {
    notifications,
    unreadCount: unreadRes.error ? 0 : (unreadRes.count ?? 0),
    subscriptions,
    webPushConfigured,
    vapidPublicKey,
    migrationMissing,
  };
}
