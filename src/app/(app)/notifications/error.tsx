"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function NotificationsError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
        <div className="grid h-12 w-12 place-items-center rounded-full bg-danger-soft text-danger">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <h2 className="text-[18px] font-semibold text-text">
            Could not load notifications
          </h2>
          <p className="max-w-sm text-[13px] text-text-muted">
            Something went wrong while fetching your inbox and notification settings.
          </p>
        </div>
        <Button type="button" variant="secondary" onClick={reset} className="mt-1 gap-2">
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Try again
        </Button>
      </CardContent>
    </Card>
  );
}
