import { Skeleton } from "@/components/ui/skeleton";

export default function LevelTestReportLoading() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-72 w-full rounded-[var(--radius-xl)]" />
      <Skeleton className="h-36 w-full rounded-[var(--radius-lg)]" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-40 rounded-[var(--radius-lg)]" />
        ))}
      </div>
    </div>
  );
}
