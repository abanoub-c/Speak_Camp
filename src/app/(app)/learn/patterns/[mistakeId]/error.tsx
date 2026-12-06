"use client";

import Link from "next/link";
import { AlertCircle, ArrowLeft, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function ExtraPracticeError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Card>
      <CardContent className="space-y-4 p-8 text-center">
        <AlertCircle className="mx-auto h-9 w-9 text-danger" />
        <h2 className="font-display text-xl font-bold text-text">Could not load extra practice</h2>
        <div className="flex justify-center gap-3">
          <Button variant="primary" onClick={() => reset()}>
            <RotateCcw className="h-4 w-4" />
            Retry
          </Button>
          <Button asChild variant="secondary">
            <Link href="/learn/patterns">
              <ArrowLeft className="h-4 w-4" />
              Back to Patterns
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
