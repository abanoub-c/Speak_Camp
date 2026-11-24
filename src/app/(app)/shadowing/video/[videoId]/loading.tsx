import { Skeleton } from "@/components/ui/skeleton";

export default function ShadowingVideoLoading() {
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Skeleton className="h-4 w-44" />
        <Skeleton className="h-8 w-96 max-w-full" />
      </div>
      <Skeleton className="h-14 w-full rounded-[var(--radius-lg)]" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <Skeleton className="aspect-video w-full rounded-[var(--radius-lg)]" />
          <Skeleton className="h-24 w-full rounded-[var(--radius-lg)]" />
        </div>
        <Skeleton className="h-[520px] w-full rounded-[var(--radius-lg)] lg:col-span-4" />
      </div>
    </div>
  );
}
