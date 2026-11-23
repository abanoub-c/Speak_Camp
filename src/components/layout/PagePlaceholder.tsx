import * as React from "react";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface PagePlaceholderProps {
  title: string;
  description: string;
  phase: string;
  highlights: string[];
  actionHref?: string;
  actionLabel?: string;
}

export function PagePlaceholder({
  title,
  description,
  phase,
  highlights,
  actionHref,
  actionLabel,
}: PagePlaceholderProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[28px] sm:text-[30px] font-bold leading-9 tracking-tight text-text">
            {title}
          </h1>
          <p className="mt-1 text-[15px] text-text-muted">{description}</p>
        </div>
        <Badge variant="ember">{phase}</Badge>
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle overline>Foundation Shell Ready</CardTitle>
            <CardDescription className="mt-1">
              This view is wired into the App Shell and ready for implementation.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul className="grid gap-2 text-[14px] text-text-muted sm:grid-cols-2">
            {highlights.map((item) => (
              <li
                key={item}
                className="flex items-center gap-2 rounded-[var(--radius-sm)] border border-border bg-surface-2 px-3 py-2 text-text"
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          {actionHref && actionLabel && (
            <div className="pt-2">
              <Button asChild variant="secondary" size="sm">
                <Link href={actionHref}>{actionLabel}</Link>
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
