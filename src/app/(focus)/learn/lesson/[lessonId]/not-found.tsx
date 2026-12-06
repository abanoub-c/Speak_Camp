import Link from "next/link";
import { ArrowLeft, Lightbulb } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function LessonNotFound() {
  return (
    <div className="mx-auto max-w-xl py-12">
      <Card>
        <CardContent className="space-y-4 p-6 text-center">
          <Lightbulb className="mx-auto h-10 w-10 text-primary" />
          <h1 className="font-display text-xl font-bold text-text">Lesson not found</h1>
          <p className="text-sm text-text-muted">
            This lesson may have been replaced or does not belong to your account.
          </p>
          <Button asChild variant="primary">
            <Link href="/learn">
              <ArrowLeft className="h-4 w-4" />
              Go to Daily Lesson
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
