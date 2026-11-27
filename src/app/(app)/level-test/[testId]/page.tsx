import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { LevelTestReportClient } from "@/features/level-test/components/LevelTestReportClient";
import { getLevelTestReportData } from "@/features/level-test/queries";
import { uuidSchema } from "@/features/level-test/schemas";
import { getCurrentUserData } from "@/features/profile/queries";

export const metadata: Metadata = {
  title: "Level Test Report",
};

interface PageProps {
  params: Promise<{ testId: string }>;
}

export default async function LevelTestReportPage({ params }: PageProps) {
  const { testId } = await params;
  if (!uuidSchema.safeParse(testId).success) {
    notFound();
  }

  const userData = await getCurrentUserData();
  if (!userData) {
    redirect(`/login?next=/level-test/${testId}`);
  }

  const report = await getLevelTestReportData(
    testId,
    userData.profile.id,
    userData.profile.cefr_level,
    userData.profile.filler_words,
  );

  if (!report) {
    notFound();
  }

  if (report.test.status === "in_progress" || report.test.status === "scoring") {
    redirect(`/level-test/session/${testId}`);
  }

  return <LevelTestReportClient data={report} />;
}
