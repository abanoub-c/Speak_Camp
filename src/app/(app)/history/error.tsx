"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function HistoryError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Card className="mx-auto flex max-w-[520px] flex-col items-center gap-4 p-8 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-full bg-danger/15 text-danger">
        <AlertTriangle className="h-6 w-6" aria-hidden="true" />
      </div>
      <div className="space-y-1">
        <h1 className="text-[18px] font-semibold text-text">Could not load speaking history</h1>
        <p className="text-[13px] text-text-muted">
          {error.message || "Something went wrong while fetching your past sessions."}
        </p>
      </div>
      <Button
        type="button"
        onClick={reset}
        iconLeft={<RotateCcw className="h-4 w-4" />}
      >
        Try again
      </Button>
    </Card>
  );
}
