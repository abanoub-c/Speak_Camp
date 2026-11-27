import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LevelTestHubClient } from "@/features/level-test/components/LevelTestHubClient";
import { getLevelTestHubData } from "@/features/level-test/queries";
import { getCurrentUserData } from "@/features/profile/queries";

export const metadata: Metadata = {
  title: "Level Test",
};

export default async function LevelTestPage() {
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect("/login?next=/level-test");
  }

  const data = await getLevelTestHubData(userData.profile.id, userData.profile.cefr_level);
  return <LevelTestHubClient data={data} />;
}
