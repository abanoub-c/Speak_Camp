import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getCurrentUserData } from "@/features/profile/queries";
import { CategoryDetailClient } from "@/features/repeat-talk/components/CategoryDetailClient";
import { getCategoryDetailData } from "@/features/repeat-talk/queries";

interface CategoryPageProps {
  params: Promise<{ categoryId: string }>;
}

export async function generateMetadata({ params }: CategoryPageProps): Promise<Metadata> {
  const { categoryId } = await params;
  const userData = await getCurrentUserData();
  if (!userData) return { title: "Repeat Talk Category" };
  const data = await getCategoryDetailData(
    categoryId,
    userData.profile.timezone,
    userData.profile.cefr_level,
  );
  return { title: data ? `${data.category.name} — Repeat Talk` : "Category not found" };
}

export default async function RepeatTalkCategoryPage({ params }: CategoryPageProps) {
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect("/login");
  }

  const { categoryId } = await params;
  const data = await getCategoryDetailData(
    categoryId,
    userData.profile.timezone,
    userData.profile.cefr_level,
  );

  if (!data) {
    notFound();
  }

  return <CategoryDetailClient data={data} />;
}
