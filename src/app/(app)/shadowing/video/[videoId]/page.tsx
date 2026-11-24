import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getCurrentUserData } from "@/features/profile/queries";
import { VideoShadowingClient } from "@/features/shadowing/components/VideoShadowingClient";
import { getShadowingVideoData } from "@/features/shadowing/queries";

export const metadata: Metadata = {
  title: "Video Shadowing",
};

interface ShadowingVideoPageProps {
  params: Promise<{ videoId: string }>;
  searchParams: Promise<{ camp?: string }>;
}

export default async function ShadowingVideoPage({
  params,
  searchParams,
}: ShadowingVideoPageProps) {
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect("/login");
  }

  const [{ videoId }, { camp }] = await Promise.all([params, searchParams]);
  const data = await getShadowingVideoData(videoId, camp);

  if (!data) {
    notFound();
  }

  return <VideoShadowingClient initialData={data} />;
}
