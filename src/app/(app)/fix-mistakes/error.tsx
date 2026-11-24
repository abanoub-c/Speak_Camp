"use client";

import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function FixMistakesError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Card className="mx-auto max-w-lg space-y-4 p-6 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-danger-soft text-danger">
        <AlertCircle className="h-6 w-6" aria-hidden="true" />
      </div>
      <div className="space-y-1">
        <h1 className="font-display text-[20px] font-bold text-text">
          Could not load Fix Your Mistakes
        </h1>
        <p className="text-[13px] text-text-muted">
          {error.message || "Something went wrong while loading your mistake tracker."}
        </p>
      </div>
      <Button type="button" onClick={reset} iconLeft={<RefreshCw className="h-4 w-4" />}>
        Try again
      </Button>
    </Card>
  );
}
