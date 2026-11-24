import Link from "next/link";
import { MicOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function SessionNotFound() {
  return (
    <Card className="mx-auto max-w-lg space-y-4 p-8 text-center">
      <MicOff className="mx-auto h-10 w-10 text-text-faint" aria-hidden="true" />
      <h1 className="font-display text-[22px] font-bold text-text">Session not found</h1>
      <p className="text-[14px] text-text-muted">
        This practice session doesn&apos;t exist or may have been deleted.
      </p>
      <div className="flex justify-center gap-3 pt-2">
        <Button asChild>
          <Link href="/practice/free-talk">Start Free Talk</Link>
        </Button>
        <Button asChild variant="secondary">
          <Link href="/today">Back to Today</Link>
        </Button>
      </div>
    </Card>
  );
}
