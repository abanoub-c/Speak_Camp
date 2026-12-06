"use client";

import { AlertCircle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function PatternsError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Card>
      <CardContent className="space-y-4 p-8 text-center">
        <AlertCircle className="mx-auto h-9 w-9 text-danger" />
        <h2 className="font-display text-xl font-bold text-text">Could not load patterns</h2>
        <Button variant="primary" onClick={() => reset()}>
          <RotateCcw className="h-4 w-4" />
          Retry
        </Button>
      </CardContent>
    </Card>
  );
}
