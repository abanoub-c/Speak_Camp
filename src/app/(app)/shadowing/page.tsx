import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUserData } from "@/features/profile/queries";
import { ShadowingLibraryClient } from "@/features/shadowing/components/ShadowingLibraryClient";
import { getShadowingLibraryData } from "@/features/shadowing/queries";

export const metadata: Metadata = {
  title: "Shadowing",
};

interface ShadowingPageProps {
  searchParams: Promise<{ camp?: string }>;
}

export default async function ShadowingPage({ searchParams }: ShadowingPageProps) {
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect("/login");
  }

  const { camp } = await searchParams;
  const data = await getShadowingLibraryData(camp);

  if (!data) {
    redirect("/login");
  }

  return <ShadowingLibraryClient initialData={data} />;
}
