import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getNotificationsPageData } from "@/features/notifications/queries";
import { NotificationsHub } from "@/features/notifications/components/NotificationsHub";
import { getCurrentUserData } from "@/features/profile/queries";

export const metadata: Metadata = {
  title: "Notifications",
};

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect("/login");
  }

  const [{ tab }, pageData] = await Promise.all([
    searchParams,
    getNotificationsPageData(userData.profile.id),
  ]);

  return (
    <NotificationsHub
      initialTab={tab === "preferences" ? "preferences" : "inbox"}
      initialNotifications={pageData.notifications}
      initialUnreadCount={pageData.unreadCount}
      initialSubscriptions={pageData.subscriptions}
      initialPrefs={userData.profile.notification_prefs}
      initialReminderTime={userData.profile.reminder_time}
      timezone={userData.profile.timezone}
      webPushConfigured={pageData.webPushConfigured}
      vapidPublicKey={pageData.vapidPublicKey}
      migrationMissing={pageData.migrationMissing}
    />
  );
}
