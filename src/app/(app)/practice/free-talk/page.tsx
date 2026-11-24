import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUserCamps } from "@/features/camps/queries";
import { FreeTalkStudio } from "@/features/evaluation/components/FreeTalkStudio";
import { getCurrentUserData } from "@/features/profile/queries";
import { getConfiguredAiProviders } from "@/lib/ai/models";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Free Talk Studio",
};

interface FreeTalkPageProps {
  searchParams: Promise<{ camp?: string }>;
}

export default async function FreeTalkPage({ searchParams }: FreeTalkPageProps) {
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect("/login");
  }

  const [{ camp: initialCampId }, camps] = await Promise.all([
    searchParams,
    getUserCamps(userData.profile.timezone),
  ]);

  const activeCamps = camps
    .filter((c) => c.effective_status === "active")
    .map((c) => ({ id: c.id, name: c.name, emoji: c.emoji }));

  let recentSessions: Array<{
    id: string;
    topic: string;
    localDate: string;
    durationSeconds: number;
    status: string;
  }> = [];

  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("practice_sessions")
      .select("id, topic, local_date, duration_seconds, status")
      .eq("user_id", userData.profile.id)
      .order("created_at", { ascending: false })
      .limit(6);

    recentSessions = (data ?? []).map((row) => ({
      id: row.id,
      topic: row.topic,
      localDate: row.local_date,
      durationSeconds: row.duration_seconds,
      status: row.status,
    }));
  }

  return (
    <FreeTalkStudio
      configuredProviders={getConfiguredAiProviders()}
      activeCamps={activeCamps}
      recentSessions={recentSessions}
      initialCampId={initialCampId}
    />
  );
}
