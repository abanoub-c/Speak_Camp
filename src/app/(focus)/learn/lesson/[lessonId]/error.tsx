"use client";

import Link from "next/link";
import { AlertCircle, ArrowLeft, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function LessonRunnerError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-xl py-12">
      <Card>
        <CardContent className="space-y-4 p-6 text-center">
          <AlertCircle className="mx-auto h-10 w-10 text-danger" />
          <h1 className="font-display text-xl font-bold text-text">Could not load this lesson</h1>
          <p className="text-sm text-text-muted">
            Something went wrong while opening your Daily Lesson. Try again or head back to the hub.
          </p>
          <div className="flex justify-center gap-3">
            <Button variant="primary" onClick={() => reset()}>
              <RotateCcw className="h-4 w-4" />
              Try again
            </Button>
            <Button asChild variant="secondary">
              <Link href="/learn">
                <ArrowLeft className="h-4 w-4" />
                Back to Daily Lesson
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
