"use client";

import * as React from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function ShadowingError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Card className="mx-auto max-w-lg p-6 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-danger/15 text-danger">
        <AlertCircle className="h-6 w-6" aria-hidden="true" />
      </div>
      <h2 className="mt-4 text-[18px] font-semibold text-text">
        Could not load Shadowing library
      </h2>
      <p className="mt-1 text-[13px] text-text-muted">
        {error.message || "Something went wrong while loading your shadowing videos."}
      </p>
      <Button type="button" onClick={reset} className="mt-5">
        <RefreshCw className="h-4 w-4" aria-hidden="true" />
        Try again
      </Button>
    </Card>
  );
}
