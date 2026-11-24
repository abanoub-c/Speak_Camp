import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function RepeatTalkFocusLoading() {
  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex items-center justify-between border-b border-border pb-4">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-8 w-24" />
      </div>
      <div className="flex justify-center gap-2">
        <Skeleton className="h-9 w-24 rounded-full" />
        <Skeleton className="h-9 w-24 rounded-full" />
        <Skeleton className="h-9 w-24 rounded-full" />
      </div>
      <Skeleton className="h-24 w-full rounded-[var(--radius-lg)]" />
      <Card className="mx-auto flex w-full max-w-[680px] flex-col items-center gap-5 p-8">
        <Skeleton className="h-52 w-52 rounded-full" />
        <Skeleton className="h-12 w-48 rounded-[var(--radius-md)]" />
      </Card>
    </div>
  );
}
