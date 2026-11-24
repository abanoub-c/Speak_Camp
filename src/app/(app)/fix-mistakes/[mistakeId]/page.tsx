import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { MistakeDrillClient } from "@/features/mistakes/components/MistakeDrillClient";
import { getMistakeDetail } from "@/features/mistakes/queries";
import { getCurrentUserData } from "@/features/profile/queries";

interface PageProps {
  params: Promise<{ mistakeId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { mistakeId } = await params;
  const detail = await getMistakeDetail(mistakeId);
  return {
    title: detail ? `Drill: ${detail.mistake.title}` : "Mistake Drill",
  };
}

export default async function MistakeDrillPage({ params }: PageProps) {
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect("/login");
  }

  const { mistakeId } = await params;
  const bundle = await getMistakeDetail(mistakeId);
  if (!bundle) {
    notFound();
  }

  return <MistakeDrillClient bundle={bundle} />;
}
