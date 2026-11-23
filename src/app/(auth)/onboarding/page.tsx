import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUserData } from "@/features/profile/queries";
import { formatTimeForInput } from "@/features/profile/schemas";
import { OnboardingWizard } from "@/features/profile/components/OnboardingWizard";

export const metadata: Metadata = {
  title: "Welcome",
};

export default async function OnboardingPage() {
  const userData = await getCurrentUserData();

  if (!userData) {
    redirect("/login");
  }

  if (userData.profile.onboarded) {
    redirect("/today");
  }

  return (
    <OnboardingWizard
      initialName={userData.profile.display_name}
      initialLevel={userData.profile.cefr_level}
      initialDailyGoal={userData.profile.daily_goal_minutes}
      initialTimezone={userData.profile.timezone}
      initialReminderTime={formatTimeForInput(userData.profile.reminder_time) || "20:00"}
    />
  );
}
