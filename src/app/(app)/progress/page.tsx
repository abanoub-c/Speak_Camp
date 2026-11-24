import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUserData } from "@/features/profile/queries";
import { ProgressClient } from "@/features/progress/components/ProgressClient";
import { getProgressPageData } from "@/features/progress/queries";

export const metadata: Metadata = {
  title: "Progress",
};

export default async function ProgressPage() {
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect("/login?next=/progress");
  }

  const data = await getProgressPageData(userData);
  return <ProgressClient data={data} />;
}
