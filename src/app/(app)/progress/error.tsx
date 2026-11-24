"use client";

import * as React from "react";
import { AlertCircle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function ProgressError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Card className="mx-auto max-w-[560px] p-6 text-center">
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-danger-soft text-danger">
        <AlertCircle className="h-5 w-5" aria-hidden="true" />
      </div>
      <h2 className="text-[19px] font-semibold text-text">Could not load Progress</h2>
      <p className="mt-1.5 text-[14px] text-text-muted">
        {error.message || "Something went wrong while loading your speaking charts and goals."}
      </p>
      <Button
        type="button"
        onClick={reset}
        className="mt-5"
        iconLeft={<RotateCcw className="h-4 w-4" />}
      >
        Try again
      </Button>
    </Card>
  );
}
