import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function ShopLoading() {
  return (
    <div className="space-y-6">
      <Card variant="hero" className="p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2.5">
            <Skeleton className="h-9 w-48" />
            <Skeleton className="h-4 w-80 max-w-full" />
          </div>
          <div className="flex gap-3">
            <Skeleton className="h-20 w-40 rounded-[var(--radius-md)]" />
            <Skeleton className="h-20 w-36 rounded-[var(--radius-md)]" />
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-2 border-t border-border pt-4">
          <Skeleton className="h-6 w-32 rounded-full" />
          <Skeleton className="h-6 w-32 rounded-full" />
          <Skeleton className="h-6 w-32 rounded-full" />
        </div>
      </Card>

      <Skeleton className="h-10 w-full max-w-xl rounded-[var(--radius-md)]" />

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, idx) => (
          <Card key={idx} className="space-y-4 p-5">
            <Skeleton className="h-36 w-full rounded-[var(--radius-md)]" />
            <div className="space-y-2">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-3/4" />
            </div>
            <Skeleton className="h-9 w-full rounded-[var(--radius-md)]" />
          </Card>
        ))}
      </div>
    </div>
  );
}
