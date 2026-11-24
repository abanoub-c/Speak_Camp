import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUserData } from "@/features/profile/queries";
import { ProfileStatsCard } from "@/features/profile/components/ProfileStatsCard";
import { ProfileForm } from "@/features/profile/components/ProfileForm";
import { AccountCard } from "@/features/profile/components/AccountCard";

export const metadata: Metadata = {
  title: "Profile",
};

export default async function ProfilePage() {
  const userData = await getCurrentUserData();

  if (!userData) {
    redirect("/login");
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-[30px] font-bold leading-9 text-text">
          Profile &amp; Settings
        </h1>
        <p className="text-[14px] text-text-muted">
          Personalize your level, timezone, theme skin, and speaking evaluation rules.
        </p>
      </div>

      <ProfileStatsCard
        profile={userData.profile}
        stats={userData.stats}
        email={userData.email}
        equippedAvatarFrame={userData.shellUser.equippedAvatarFrame}
        equippedProfileBadge={userData.shellUser.equippedProfileBadge}
      />

      <ProfileForm profile={userData.profile} ownedThemes={userData.ownedThemes} />

      <AccountCard email={userData.email} />
    </div>
  );
}
