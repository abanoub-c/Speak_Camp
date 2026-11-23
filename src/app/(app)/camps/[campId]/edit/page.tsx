import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getCurrentUserData } from "@/features/profile/queries";
import { getCampById } from "@/features/camps/queries";
import { getLocalToday } from "@/lib/date/tz";
import { CampWizard } from "@/features/camps/components/CampWizard/CampWizard";

export const metadata: Metadata = {
  title: "Edit Camp",
};

export default async function EditCampPage({
  params,
}: {
  params: Promise<{ campId: string }>;
}) {
  const { campId } = await params;
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect(`/login?next=/camps/${campId}/edit`);
  }

  const camp = await getCampById(campId, userData.profile.timezone);
  if (!camp) {
    notFound();
  }

  const localToday = getLocalToday(userData.profile.timezone);

  return (
    <CampWizard
      mode="edit"
      localToday={localToday}
      defaultCefrLevel={userData.profile.cefr_level}
      defaultReminderTime={userData.profile.reminder_time}
      existingCamp={camp}
    />
  );
}
