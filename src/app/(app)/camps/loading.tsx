import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function CampsLoading() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-36" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <Skeleton className="h-10 w-28 rounded-[var(--radius-md)]" />
      </div>

      <Skeleton className="h-10 w-80 max-w-full rounded-[var(--radius-md)]" />

      <div className="grid gap-5 lg:grid-cols-2">
        {[0, 1].map((idx) => (
          <Card key={idx} className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center">
            <Skeleton className="h-[104px] w-[104px] shrink-0 rounded-full" />
            <div className="flex-1 space-y-3">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-4 w-64 max-w-full" />
              <div className="flex gap-2">
                <Skeleton className="h-6 w-28 rounded-[var(--radius-sm)]" />
                <Skeleton className="h-6 w-32 rounded-[var(--radius-sm)]" />
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
