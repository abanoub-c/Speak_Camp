import Link from "next/link";
import { ArrowLeft, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function MistakeDrillNotFound() {
  return (
    <Card className="mx-auto max-w-lg space-y-4 p-8 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-surface-2 text-text-muted">
        <Wrench className="h-6 w-6" aria-hidden="true" />
      </div>
      <div className="space-y-1">
        <h1 className="font-display text-[22px] font-bold text-text">Mistake target not found</h1>
        <p className="text-[13px] text-text-muted">
          This mistake may have been removed or belongs to another account.
        </p>
      </div>
      <Button asChild>
        <Link href="/fix-mistakes" className="inline-flex items-center gap-1.5">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Fix Your Mistakes
        </Link>
      </Button>
    </Card>
  );
}
