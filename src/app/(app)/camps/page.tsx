import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getCurrentUserData } from "@/features/profile/queries";
import { getUserCamps } from "@/features/camps/queries";
import { CampsListClient } from "@/features/camps/components/CampsListClient";
import { getLocalToday } from "@/lib/date/tz";

export const metadata: Metadata = {
  title: "Camps",
};

export default async function CampsPage() {
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect("/login?next=/camps");
  }

  const timezone = userData.profile.timezone;
  const localToday = getLocalToday(timezone);
  const camps = await getUserCamps(timezone);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold leading-tight text-text sm:text-[30px]">Camps</h1>
          <p className="mt-1 text-[14px] text-text-muted">
            Focused speaking programs with your chosen exercises, schedule, and fluency goals.
          </p>
        </div>

        <Button asChild size="md">
          <Link href="/camps/new">
            <Plus className="h-4 w-4" aria-hidden="true" />
            New camp
          </Link>
        </Button>
      </div>

      <CampsListClient camps={camps} localToday={localToday} />
    </div>
  );
}
