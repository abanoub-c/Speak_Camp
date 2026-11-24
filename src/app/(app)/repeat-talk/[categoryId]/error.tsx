"use client";

import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function CategoryError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Card className="mx-auto max-w-lg space-y-4 p-6 text-center">
      <AlertCircle className="mx-auto h-8 w-8 text-danger" aria-hidden="true" />
      <div className="space-y-1">
        <h2 className="text-[18px] font-semibold text-text">Could not load category</h2>
        <p className="text-[13px] text-text-muted">
          {error.message || "Something went wrong loading this category's history and charts."}
        </p>
      </div>
      <Button type="button" onClick={reset} iconLeft={<RefreshCw className="h-4 w-4" />}>
        Try again
      </Button>
    </Card>
  );
}
