import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function ExtraPracticeNotFound() {
  return (
    <Card>
      <CardContent className="space-y-4 p-8 text-center">
        <h2 className="font-display text-xl font-bold text-text">Pattern not found</h2>
        <p className="text-sm text-text-muted">
          This pattern could not be found in your account.
        </p>
        <Button asChild variant="primary">
          <Link href="/learn/patterns">
            <ArrowLeft className="h-4 w-4" />
            Back to Patterns
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
