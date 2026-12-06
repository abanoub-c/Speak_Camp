import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function ExtraPracticeLoading() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-8 w-44" />
      <Card>
        <CardContent className="space-y-4 p-6">
          <Skeleton className="h-7 w-64" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </CardContent>
      </Card>
    </div>
  );
}
