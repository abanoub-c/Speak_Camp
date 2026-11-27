"use client";

import { AlertCircle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function LevelTestError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Card className="mx-auto max-w-lg p-6 text-center space-y-4">
      <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-danger-soft text-danger">
        <AlertCircle className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="font-display text-[20px] font-bold text-text">
        Could not load Level Test
      </h1>
      <p className="text-[14px] text-text-muted">
        {error.message || "Something went wrong while loading your speaking level tests."}
      </p>
      <Button onClick={reset}>
        <RotateCcw className="h-4 w-4" aria-hidden="true" />
        Try again
      </Button>
    </Card>
  );
}
