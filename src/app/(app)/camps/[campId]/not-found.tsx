import Link from "next/link";
import { Tent } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function CampNotFound() {
  return (
    <Card className="mx-auto max-w-[520px] p-8 text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary">
        <Tent className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="text-[22px] font-bold text-text">Camp not found</h1>
      <p className="mt-2 text-[14px] text-text-muted">
        This camp may have been deleted or doesn&apos;t belong to your account.
      </p>
      <div className="mt-6 flex items-center justify-center gap-3">
        <Button asChild>
          <Link href="/camps">Back to camps</Link>
        </Button>
        <Button asChild variant="secondary">
          <Link href="/camps/new">Create new camp</Link>
        </Button>
      </div>
    </Card>
  );
}
