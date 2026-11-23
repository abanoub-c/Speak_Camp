import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUserData } from "@/features/profile/queries";
import { getLocalToday } from "@/lib/date/tz";
import { CampWizard } from "@/features/camps/components/CampWizard/CampWizard";

export const metadata: Metadata = {
  title: "New Camp",
};

export default async function NewCampPage() {
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect("/login?next=/camps/new");
  }

  const localToday = getLocalToday(userData.profile.timezone);

  return (
    <CampWizard
      mode="create"
      localToday={localToday}
      defaultCefrLevel={userData.profile.cefr_level}
      defaultReminderTime={userData.profile.reminder_time}
    />
  );
}
