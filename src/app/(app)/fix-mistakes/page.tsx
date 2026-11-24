import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FixMistakesClient } from "@/features/mistakes/components/FixMistakesClient";
import { getFixMistakesHubData } from "@/features/mistakes/queries";
import { getCurrentUserData } from "@/features/profile/queries";

export const metadata: Metadata = {
  title: "Fix Your Mistakes",
};

export default async function FixMistakesPage() {
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect("/login");
  }

  const hubData = await getFixMistakesHubData();

  return (
    <FixMistakesClient
      initialMistakes={hubData.mistakes}
      analyzedRecordingCount={hubData.analyzedRecordingCount}
      migrationMissing={hubData.migrationMissing}
    />
  );
}
