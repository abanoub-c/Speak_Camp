import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function AppLoading() {
  return (
    <div className="space-y-6" aria-label="Loading page">
      <div className="space-y-2">
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>

      <Card className="space-y-4">
        <Skeleton className="h-5 w-36" />
        <Skeleton className="h-24 w-full rounded-[var(--radius-md)]" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Skeleton className="h-20 w-full rounded-[var(--radius-md)]" />
          <Skeleton className="h-20 w-full rounded-[var(--radius-md)]" />
          <Skeleton className="h-20 w-full rounded-[var(--radius-md)]" />
        </div>
      </Card>
    </div>
  );
}
