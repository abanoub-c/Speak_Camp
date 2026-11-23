import type { Metadata } from "next";
import { PagePlaceholder } from "@/components/layout/PagePlaceholder";

export const metadata: Metadata = {
  title: "Notifications",
};

export default function NotificationsPage() {
  return (
    <PagePlaceholder
      title="Notifications"
      description="Daily reminders, streak alerts, camp milestones, and personal bests."
      phase="Phase 10"
      highlights={[
        "In-app notification center with unread badge",
        "Web Push opt-in with quiet hours configuration",
        "Streak-at-risk alerts 2 hours before local midnight",
        "Weekly practice summary every Sunday",
      ]}
    />
  );
}
