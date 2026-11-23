import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function CampDetailLoading() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-5 w-24" />
      <Card className="flex flex-col gap-6 p-7 md:flex-row md:items-center">
        <Skeleton className="h-[168px] w-[168px] shrink-0 rounded-full" />
        <div className="flex-1 space-y-4">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-96 max-w-full" />
          <div className="flex gap-2">
            <Skeleton className="h-7 w-36" />
            <Skeleton className="h-7 w-24" />
            <Skeleton className="h-7 w-28" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-8 w-24" />
          </div>
        </div>
      </Card>
      <Card className="space-y-4 p-6">
        <Skeleton className="h-5 w-36" />
        <div className="grid grid-cols-7 gap-2 sm:grid-cols-10">
          {Array.from({ length: 14 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full rounded-[var(--radius-sm)]" />
          ))}
        </div>
      </Card>
    </div>
  );
}
