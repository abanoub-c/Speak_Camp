"use client";

import Link from "next/link";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function SessionResultsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Card className="mx-auto max-w-lg space-y-4 p-8 text-center">
      <AlertCircle className="mx-auto h-10 w-10 text-danger" aria-hidden="true" />
      <h1 className="font-display text-[22px] font-bold text-text">
        Couldn&apos;t load session results
      </h1>
      <p className="text-[14px] text-text-muted">
        {error.message || "Something went wrong while fetching this recording."}
      </p>
      <div className="flex justify-center gap-3 pt-2">
        <Button type="button" onClick={reset} iconLeft={<RefreshCw className="h-4 w-4" />}>
          Try again
        </Button>
        <Button asChild variant="secondary">
          <Link href="/today">Back to Today</Link>
        </Button>
      </div>
    </Card>
  );
}
