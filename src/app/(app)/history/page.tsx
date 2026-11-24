import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { HistoryClient } from "@/features/history/components/HistoryClient";
import { getHistoryPageData, type HistoryFilters } from "@/features/history/queries";
import { getCurrentUserData } from "@/features/profile/queries";
import { SESSION_EXERCISE_TYPES, type SessionExerciseType } from "@/types/domain";

export const metadata: Metadata = {
  title: "History",
};

interface HistoryPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function HistoryPage({ searchParams }: HistoryPageProps) {
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect("/login?next=/history");
  }

  const sp = await searchParams;
  const rawType = firstParam(sp.type);
  const exerciseType: SessionExerciseType | "all" =
    rawType && (SESSION_EXERCISE_TYPES as readonly string[]).includes(rawType)
      ? (rawType as SessionExerciseType)
      : "all";

  const rawRange = firstParam(sp.range);
  const range: "7d" | "30d" | "90d" | "all" =
    rawRange === "7d" || rawRange === "30d" || rawRange === "90d" ? rawRange : "all";

  const parsedPage = Number.parseInt(firstParam(sp.page) ?? "1", 10);

  const filters: HistoryFilters = {
    campId: firstParam(sp.camp),
    exerciseType,
    categoryId: firstParam(sp.category),
    range,
    from: firstParam(sp.from),
    to: firstParam(sp.to),
    query: firstParam(sp.q),
    page: Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1,
  };

  const data = await getHistoryPageData(userData.profile.timezone, filters);

  return <HistoryClient data={data} filters={filters} />;
}
