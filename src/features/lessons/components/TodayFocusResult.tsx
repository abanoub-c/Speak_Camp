"use client";

import * as React from "react";
import Link from "next/link";
import { Award, CheckCircle2, ChevronDown, ChevronUp, Target, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { REQUIRED_GOOD_USE_DAYS } from "@/features/lessons/lib/graduation";
import type { SessionFocusCheckDisplay } from "@/features/lessons/queries";

export interface TodayFocusResultProps {
  items: readonly SessionFocusCheckDisplay[];
}

export function TodayFocusResult({ items }: TodayFocusResultProps) {
  const [expandedId, setExpandedId] = React.useState<string | null>(null);

  if (items.length === 0) return null;

  return (
    <Card className="space-y-3 border-accent/35 bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Target className="h-4 w-4 text-accent" aria-hidden="true" />
          <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-accent">
            Today&apos;s focus check
          </h2>
        </div>
        <Link
          href="/learn"
          className="text-[12px] font-semibold text-primary hover:underline"
        >
          Daily Lesson →
        </Link>
      </div>

      <div className="space-y-2.5">
        {items.map((item) => {
          const total = item.correctUses + item.errors;
          const clean = item.correctUses > 0 && item.errors === 0;
          const isExpanded = expandedId === item.id;

          return (
            <div
              key={item.id}
              className="rounded-[var(--radius-md)] border border-border bg-bg-subtle p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {clean ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                  )}
                  <span className="text-sm font-semibold text-text">{item.label}</span>
                  <Badge variant={clean ? "green" : "warning"}>
                    {item.correctUses} / {total} clean
                  </Badge>
                  {item.status === "learned" ? (
                    <Badge variant="green" className="gap-1">
                      <Award className="h-3 w-3" />
                      Learned!
                    </Badge>
                  ) : (
                    <span className="text-xs text-text-muted">
                      {item.goodUseDaysCount}/{REQUIRED_GOOD_USE_DAYS} clean days
                    </span>
                  )}
                </div>

                {item.examples.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setExpandedId(isExpanded ? null : item.id)}
                  >
                    {isExpanded ? (
                      <>
                        Hide examples
                        <ChevronUp className="h-3.5 w-3.5" />
                      </>
                    ) : (
                      <>
                        Examples ({item.examples.length})
                        <ChevronDown className="h-3.5 w-3.5" />
                      </>
                    )}
                  </Button>
                )}
              </div>

              {isExpanded && item.examples.length > 0 && (
                <ul className="mt-3 space-y-1.5 border-t border-border pt-2.5 text-xs">
                  {item.examples.map((ex, idx) => (
                    <li key={`${item.id}-ex-${idx}`} className="flex items-start gap-2">
                      {ex.correct ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                      ) : (
                        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
                      )}
                      <span className="text-text-muted">
                        <span className={ex.correct ? "text-text" : "text-danger line-through"}>
                          “{ex.text}”
                        </span>
                        {ex.correction && (
                          <>
                            {" → "}
                            <span className="font-medium text-accent">“{ex.correction}”</span>
                          </>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
