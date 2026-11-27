"use client";

import Link from "next/link";
import { AlertCircle, ArrowLeft, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function LevelTestSessionError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex flex-1 items-center justify-center py-12">
      <Card className="w-full max-w-md p-6 text-center space-y-4">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-danger-soft text-danger">
          <AlertCircle className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="font-display text-[20px] font-bold text-text">
          Could not load your test session
        </h1>
        <p className="text-[14px] text-text-muted">
          {error.message || "Your completed answers are safely saved. Try reloading."}
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <Button variant="secondary" asChild>
            <Link href="/level-test">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Level Test Hub
            </Link>
          </Button>
          <Button onClick={reset}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Try again
          </Button>
        </div>
      </Card>
    </div>
  );
}
