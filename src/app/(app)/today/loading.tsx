import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function TodayLoading() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="space-y-5 p-6 lg:col-span-5">
          <Skeleton className="h-4 w-28" />
          <div className="flex items-end gap-4">
            <Skeleton className="h-16 w-16 rounded-[var(--radius-md)]" />
            <Skeleton className="h-24 w-28" />
          </div>
          <Skeleton className="h-4 w-56 max-w-full" />
          <div className="grid grid-cols-7 gap-2 pt-2">
            {Array.from({ length: 7 }).map((_, i) => (
              <Skeleton key={i} className="h-2 w-full" />
            ))}
          </div>
          <div className="flex gap-8 border-t border-border pt-4">
            <Skeleton className="h-12 w-28" />
            <Skeleton className="h-12 w-24" />
          </div>
        </Card>

        <Card className="flex flex-col justify-between p-6 lg:col-span-7">
          <div className="space-y-4">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-4/5" />
          </div>
          <div className="mt-8 flex items-center justify-between border-t border-border pt-4">
            <Skeleton className="h-4 w-28" />
            <div className="flex gap-2">
              <Skeleton className="h-8 w-16 rounded-[var(--radius-sm)]" />
              <Skeleton className="h-8 w-28 rounded-[var(--radius-sm)]" />
            </div>
          </div>
        </Card>
      </div>

      <Card className="flex flex-col gap-6 p-6 md:flex-row md:items-center">
        <Skeleton className="h-[136px] w-[136px] shrink-0 rounded-full" />
        <div className="flex-1 space-y-3">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-7 w-56" />
          <div className="flex gap-2">
            <Skeleton className="h-6 w-20" />
            <Skeleton className="h-6 w-24" />
            <Skeleton className="h-6 w-24" />
          </div>
        </div>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Card key={i} className="space-y-3 p-5">
            <Skeleton className="h-11 w-11 rounded-[var(--radius-md)]" />
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-4 w-44 max-w-full" />
          </Card>
        ))}
      </div>
    </div>
  );
}
