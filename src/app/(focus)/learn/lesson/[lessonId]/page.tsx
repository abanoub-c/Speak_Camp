import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { LessonRunner } from "@/features/lessons/components/LessonRunner";
import { getLessonRunnerData } from "@/features/lessons/queries";
import { getCurrentUserData } from "@/features/profile/queries";

export const metadata: Metadata = {
  title: "Daily Lesson",
};

interface LessonPageProps {
  params: Promise<{ lessonId: string }>;
}

export default async function DailyLessonRunnerPage({ params }: LessonPageProps) {
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect("/login");
  }

  const { lessonId } = await params;
  const bundle = await getLessonRunnerData(lessonId);
  if (!bundle) {
    notFound();
  }

  return <LessonRunner bundle={bundle} />;
}
