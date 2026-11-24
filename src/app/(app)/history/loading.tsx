import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function HistoryLoading() {
  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-36" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-10 w-32 rounded-[var(--radius-md)]" />
      </div>

      <Skeleton className="h-10 w-64 rounded-[var(--radius-md)]" />

      <Card className="space-y-3 p-5">
        <Skeleton className="h-10 w-full rounded-[var(--radius-sm)]" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[0, 1, 2, 3, 4].map((idx) => (
            <Skeleton key={idx} className="h-9 w-full rounded-[var(--radius-sm)]" />
          ))}
        </div>
      </Card>

      <div className="space-y-3">
        {[0, 1, 2, 3].map((idx) => (
          <Card key={idx} className="space-y-3 p-5">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Skeleton className="h-10 w-10 rounded-[var(--radius-md)]" />
                <div className="space-y-2">
                  <Skeleton className="h-5 w-52" />
                  <Skeleton className="h-3.5 w-64" />
                </div>
              </div>
              <Skeleton className="h-8 w-24 rounded-[var(--radius-sm)]" />
            </div>
            <div className="flex gap-2">
              <Skeleton className="h-6 w-20 rounded-[var(--radius-sm)]" />
              <Skeleton className="h-6 w-24 rounded-[var(--radius-sm)]" />
              <Skeleton className="h-6 w-24 rounded-[var(--radius-sm)]" />
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
