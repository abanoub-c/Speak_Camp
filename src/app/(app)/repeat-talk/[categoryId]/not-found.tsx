import Link from "next/link";
import { Repeat } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function CategoryNotFound() {
  return (
    <Card className="mx-auto max-w-md space-y-4 p-8 text-center">
      <Repeat className="mx-auto h-8 w-8 text-text-faint" aria-hidden="true" />
      <div className="space-y-1">
        <h1 className="font-display text-[20px] font-bold text-text">Category not found</h1>
        <p className="text-[13px] text-text-muted">
          This Repeat Talk category may have been removed or is unavailable.
        </p>
      </div>
      <Button asChild>
        <Link href="/repeat-talk">Back to Repeat Talk</Link>
      </Button>
    </Card>
  );
}
