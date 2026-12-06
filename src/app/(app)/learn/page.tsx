import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LearnHubClient } from "@/features/lessons/components/LearnHubClient";
import { getLearnHubData } from "@/features/lessons/queries";
import { getCurrentUserData } from "@/features/profile/queries";

export const metadata: Metadata = {
  title: "Daily Lesson",
};

export default async function LearnPage() {
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect("/login");
  }

  const data = await getLearnHubData();
  return <LearnHubClient initialData={data} />;
}
