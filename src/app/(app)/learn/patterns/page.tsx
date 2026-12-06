import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PatternsLibraryClient } from "@/features/lessons/components/PatternsLibraryClient";
import { getPatternsLibraryData } from "@/features/lessons/queries";
import { getCurrentUserData } from "@/features/profile/queries";

export const metadata: Metadata = {
  title: "Detected Patterns",
};

export default async function PatternsPage() {
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect("/login");
  }

  const data = await getPatternsLibraryData();
  return <PatternsLibraryClient data={data} />;
}
