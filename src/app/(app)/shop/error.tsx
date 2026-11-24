"use client";

import * as React from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function ShopError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Card className="mx-auto max-w-lg p-8 text-center">
      <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-danger-soft text-danger">
        <AlertCircle className="h-6 w-6" aria-hidden="true" />
      </div>
      <h2 className="mt-4 font-display text-[20px] font-bold text-text">
        Couldn&apos;t load the Camp Shop
      </h2>
      <p className="mt-1.5 text-[14px] text-text-muted">
        {error.message || "Something went wrong while loading shop items and inventory."}
      </p>
      <Button
        type="button"
        variant="primary"
        size="md"
        className="mt-5"
        onClick={reset}
        iconLeft={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
      >
        Try again
      </Button>
    </Card>
  );
}
