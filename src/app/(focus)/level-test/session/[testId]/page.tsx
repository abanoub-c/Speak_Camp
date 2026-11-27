import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { LevelTestRunner } from "@/features/level-test/components/LevelTestRunner";
import { getLevelTestSessionData } from "@/features/level-test/queries";
import { uuidSchema } from "@/features/level-test/schemas";
import { getCurrentUserData } from "@/features/profile/queries";

export const metadata: Metadata = {
  title: "Speaking Level Test",
};

interface PageProps {
  params: Promise<{ testId: string }>;
}

export default async function LevelTestSessionPage({ params }: PageProps) {
  const { testId } = await params;
  if (!uuidSchema.safeParse(testId).success) {
    notFound();
  }

  const userData = await getCurrentUserData();
  if (!userData) {
    redirect(`/login?next=/level-test/session/${testId}`);
  }

  const sessionData = await getLevelTestSessionData(testId, userData.profile.id);
  if (!sessionData) {
    notFound();
  }

  if (sessionData.test.status === "completed") {
    redirect(`/level-test/${testId}`);
  }

  return <LevelTestRunner data={sessionData} />;
}
