import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUserData } from "@/features/profile/queries";
import { AiShadowingClient } from "@/features/shadowing/components/AiShadowingClient";
import { getAiShadowingPageData } from "@/features/shadowing/queries";

export const metadata: Metadata = {
  title: "AI 1-Minute Voice Shadowing",
};

interface AiShadowingPageProps {
  searchParams: Promise<{ camp?: string; clip?: string }>;
}

export default async function AiShadowingPage({ searchParams }: AiShadowingPageProps) {
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect("/login");
  }

  const { camp, clip } = await searchParams;
  const data = await getAiShadowingPageData(camp);

  if (!data) {
    redirect("/login");
  }

  return <AiShadowingClient initialData={data} initialClipId={clip} />;
}
