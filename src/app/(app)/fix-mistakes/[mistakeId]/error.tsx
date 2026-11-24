"use client";

import Link from "next/link";
import { AlertCircle, ArrowLeft, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function MistakeDrillError({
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
          Could not load this drill
        </h1>
        <p className="text-[13px] text-text-muted">
          {error.message || "Something went wrong while loading this mistake drill."}
        </p>
      </div>
      <div className="flex items-center justify-center gap-2">
        <Button asChild variant="secondary">
          <Link href="/fix-mistakes" className="inline-flex items-center gap-1.5">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            All mistakes
          </Link>
        </Button>
        <Button type="button" onClick={reset} iconLeft={<RefreshCw className="h-4 w-4" />}>
          Try again
        </Button>
      </div>
    </Card>
  );
}
