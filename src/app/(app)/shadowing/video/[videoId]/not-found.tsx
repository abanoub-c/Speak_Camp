import Link from "next/link";
import { ArrowLeft, Youtube } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function ShadowingVideoNotFound() {
  return (
    <Card className="mx-auto max-w-md p-8 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary">
        <Youtube className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="mt-4 text-[20px] font-bold text-text">Video not found</h1>
      <p className="mt-1 text-[14px] text-text-muted">
        This shadowing video may have been removed or you may not have access to it.
      </p>
      <Button asChild className="mt-5">
        <Link href="/shadowing">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Shadowing library
        </Link>
      </Button>
    </Card>
  );
}
