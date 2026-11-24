import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function ProgressLoading() {
  return (
    <div className="space-y-6">
      {/* Header + global range toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-36" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <Skeleton className="h-10 w-56 rounded-[var(--radius-md)]" />
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6">
        {[0, 1, 2, 3].map((i) => (
          <Card key={i} className="space-y-3 p-5 sm:p-6">
            <Skeleton className="h-9 w-9 rounded-[var(--radius-md)]" />
            <Skeleton className="h-10 w-20" />
            <Skeleton className="h-4 w-28" />
          </Card>
        ))}
      </div>

      {/* Current camp progress card */}
      <Card className="flex flex-col gap-6 p-6 md:flex-row md:items-center">
        <Skeleton className="h-[168px] w-[168px] shrink-0 self-center rounded-full" />
        <div className="flex-1 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-6 w-52" />
            </div>
            <Skeleton className="h-9 w-36 rounded-[var(--radius-md)]" />
          </div>
          <Skeleton className="h-5 w-full rounded-[var(--radius-sm)]" />
          <div className="flex justify-between">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-3 w-16" />
          </div>
        </div>
      </Card>

      {/* Charts grid (max 3 per row) */}
      <div className="space-y-3">
        <Skeleton className="h-4 w-20" />
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} className="space-y-4 p-5">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-6 w-28 rounded-[var(--radius-sm)]" />
              </div>
              <Skeleton className="h-9 w-24" />
              <Skeleton className="h-[220px] w-full rounded-[var(--radius-md)] sm:h-[260px]" />
            </Card>
          ))}
        </div>
      </div>

      {/* Goals panel */}
      <Card className="space-y-4 p-6">
        <Skeleton className="h-5 w-44" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="grid grid-cols-1 gap-3 sm:grid-cols-[200px_1fr_140px_100px]">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-3 w-full self-center" />
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-6 w-20" />
          </div>
        ))}
      </Card>
    </div>
  );
}
