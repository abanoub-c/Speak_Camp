import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopClient } from "@/features/gamification/components/ShopClient";
import { getShopPageData } from "@/features/gamification/queries";
import { getCurrentUserData } from "@/features/profile/queries";

export const metadata: Metadata = {
  title: "Shop",
};

interface ShopPageProps {
  searchParams: Promise<{ tab?: string }>;
}

export default async function ShopPage({ searchParams }: ShopPageProps) {
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect("/login");
  }

  const [{ tab }, shopData] = await Promise.all([
    searchParams,
    getShopPageData(
      userData.profile.id,
      userData.profile.theme,
      userData.stats.points_balance,
      userData.stats.lifetime_points,
      userData.stats.streak_freezes,
    ),
  ]);

  return <ShopClient initialData={shopData} initialTab={tab} />;
}
