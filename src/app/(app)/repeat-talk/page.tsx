import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUserData } from "@/features/profile/queries";
import { RepeatTalkHomeClient } from "@/features/repeat-talk/components/RepeatTalkHomeClient";
import { getRepeatTalkHomeData } from "@/features/repeat-talk/queries";

export const metadata: Metadata = {
  title: "Repeat Talk",
};

interface RepeatTalkPageProps {
  searchParams: Promise<{ camp?: string }>;
}

export default async function RepeatTalkPage({ searchParams }: RepeatTalkPageProps) {
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect("/login?next=/repeat-talk");
  }

  const { camp } = await searchParams;
  const data = await getRepeatTalkHomeData(
    userData.profile.timezone,
    userData.profile.cefr_level,
    camp,
  );

  return <RepeatTalkHomeClient initialData={data} />;
}
