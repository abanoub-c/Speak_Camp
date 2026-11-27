import { Skeleton } from "@/components/ui/skeleton";

export default function LevelTestSessionLoading() {
  return (
    <div className="space-y-6 py-4">
      <div className="flex items-center justify-between">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-6 w-28 rounded-full" />
      </div>
      <Skeleton className="h-2 w-full rounded-full" />
      <Skeleton className="h-[420px] w-full rounded-[var(--radius-xl)]" />
    </div>
  );
}
