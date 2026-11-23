import * as React from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export interface CampsEmptyStateProps {
  title: string;
  description: string;
  showCreateCta?: boolean;
}

export function CampsEmptyState({
  title,
  description,
  showCreateCta = true,
}: CampsEmptyStateProps) {
  return (
    <Card className="flex flex-col items-center justify-center px-6 py-12 text-center">
      {/* Simple token-colored campsite line-art illustration */}
      <svg
        width="120"
        height="88"
        viewBox="0 0 120 88"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="mb-5"
        aria-hidden="true"
      >
        <circle cx="94" cy="20" r="8" stroke="var(--warning)" strokeWidth="1.75" opacity="0.7" />
        <circle cx="24" cy="18" r="2" fill="var(--text-faint)" />
        <circle cx="38" cy="12" r="1.5" fill="var(--text-faint)" />
        <circle cx="76" cy="14" r="1.5" fill="var(--text-faint)" />
        <path
          d="M14 72L60 22L106 72H14Z"
          fill="var(--primary-soft)"
          stroke="var(--primary)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M60 22V72"
          stroke="var(--primary)"
          strokeWidth="1.75"
          strokeLinecap="round"
          opacity="0.55"
        />
        <path
          d="M46 72L60 47L74 72H46Z"
          fill="var(--surface)"
          stroke="var(--accent)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M6 72H114"
          stroke="var(--border)"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>

      <h2 className="text-[20px] font-semibold text-text">{title}</h2>
      <p className="mt-2 max-w-[420px] text-[14px] text-text-muted">{description}</p>

      {showCreateCta && (
        <Button asChild size="lg" className="mt-6">
          <Link href="/camps/new">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create your first camp
          </Link>
        </Button>
      )}
    </Card>
  );
}
