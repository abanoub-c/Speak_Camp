import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MistakeDrillClient } from "@/features/mistakes/components/MistakeDrillClient";
import { getMistakeDetail } from "@/features/mistakes/queries";
import { getCurrentUserData } from "@/features/profile/queries";

interface PageProps {
  params: Promise<{ mistakeId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { mistakeId } = await params;
  const detail = await getMistakeDetail(mistakeId);
  return {
    title: detail ? `Extra practice: ${detail.mistake.title}` : "Extra Practice",
  };
}

export default async function ExtraPracticePatternPage({ params }: PageProps) {
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect("/login");
  }

  const { mistakeId } = await params;
  const bundle = await getMistakeDetail(mistakeId);
  if (!bundle) {
    notFound();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button asChild variant="ghost" size="sm" className="-ml-2">
          <Link href="/learn/patterns">
            <ArrowLeft className="h-4 w-4" />
            Back to Detected Patterns
          </Link>
        </Button>
        <Badge variant="default">Optional extra practice</Badge>
      </div>
      <MistakeDrillClient bundle={bundle} />
    </div>
  );
}
