import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function CategoryDetailLoading() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-4 w-44" />
      <Card className="p-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Skeleton className="h-14 w-14 rounded-[var(--radius-lg)]" />
            <div className="space-y-2">
              <Skeleton className="h-7 w-48" />
              <Skeleton className="h-4 w-56" />
            </div>
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-11 w-36 rounded-[var(--radius-md)]" />
            <Skeleton className="h-11 w-32 rounded-[var(--radius-md)]" />
          </div>
        </div>
      </Card>
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-[340px] rounded-[var(--radius-lg)]" />
        ))}
      </div>
    </div>
  );
}
