"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function ProfileError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Card className="mx-auto max-w-[520px] text-center">
      <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-danger-soft text-danger">
        <AlertTriangle className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
      </div>
      <h1 className="mt-4 font-display text-[22px] font-bold text-text">
        Couldn&apos;t load your profile
      </h1>
      <p className="mt-1.5 text-[14px] text-text-muted">
        Something went wrong while fetching your settings. Check your connection and try again.
      </p>
      <div className="mt-5 flex justify-center">
        <Button
          type="button"
          variant="primary"
          onClick={reset}
          iconLeft={<RotateCcw className="h-4 w-4" strokeWidth={1.75} />}
        >
          Try again
        </Button>
      </div>
    </Card>
  );
}
