import { Skeleton } from "@/components/ui/skeleton";

export default function LevelTestLoading() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-5 w-96 max-w-full" />
      </div>
      <Skeleton className="h-60 w-full rounded-[var(--radius-xl)]" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Skeleton className="h-80 lg:col-span-5 rounded-[var(--radius-lg)]" />
        <Skeleton className="h-80 lg:col-span-7 rounded-[var(--radius-lg)]" />
      </div>
    </div>
  );
}
