import Link from "next/link";
import { ArrowLeft, GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function LevelTestNotFound() {
  return (
    <Card className="mx-auto max-w-lg p-8 text-center space-y-4">
      <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-primary-soft text-primary">
        <GraduationCap className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="font-display text-[22px] font-bold text-text">Level Test not found</h1>
      <p className="text-[14px] text-text-muted">
        This Level Test report doesn&apos;t exist or belongs to another account.
      </p>
      <Button asChild>
        <Link href="/level-test">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Go to Level Test
        </Link>
      </Button>
    </Card>
  );
}
