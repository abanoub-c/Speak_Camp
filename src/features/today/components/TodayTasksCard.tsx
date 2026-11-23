import * as React from "react";
import Link from "next/link";
import { Check, Coffee, Headphones, Play, Repeat } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { TodayTasksResult } from "../lib/tasks";

export interface TodayTasksCardProps {
  result: TodayTasksResult;
}

export function TodayTasksCard({ result }: TodayTasksCardProps) {
  if (result.activeCampCount === 0) {
    return null;
  }

  const showCampBadge = result.activeCampCount > 1;

  return (
    <Card aria-label="Today's practice checklist">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-text-muted">
          Today&apos;s practice
        </h2>
        {result.isRestDay ? (
          <Badge>Rest day</Badge>
        ) : (
          <span className="font-num text-[13px] font-medium text-text-muted">
            {result.doneCount} of {result.totalCount} done · {result.completedMinutes} /{" "}
            {result.targetMinutes} min
          </span>
        )}
      </div>

      {result.isRestDay ? (
        <div className="flex items-center gap-3.5 rounded-[var(--radius-md)] border border-border bg-bg-subtle p-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-surface-2 text-text-muted">
            <Coffee className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-[15px] font-semibold text-text">Scheduled rest day</p>
            <p className="text-[13px] text-text-muted">
              Your active camp skips today&apos;s weekday. Rest up or use Quick Start below for a
              bonus session.
            </p>
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {result.tasks.map((task) => {
            const isShadowing = task.exerciseType === "shadowing";

            return (
              <li
                key={task.id}
                className="flex flex-wrap items-center gap-3.5 py-3.5 first:pt-0 last:pb-0"
              >
                {/* Check indicator */}
                <span
                  aria-label={task.done ? "Completed" : "Not started"}
                  className={cn(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
                    task.done
                      ? "border-accent bg-accent text-primary-fg"
                      : "border-border bg-transparent",
                  )}
                >
                  {task.done && <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />}
                </span>

                {/* Exercise icon */}
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)]"
                  style={{
                    backgroundColor: isShadowing
                      ? "color-mix(in srgb, var(--m-shadow) 16%, transparent)"
                      : "color-mix(in srgb, var(--m-wpm) 16%, transparent)",
                    color: isShadowing ? "var(--m-shadow)" : "var(--m-wpm)",
                  }}
                  aria-hidden="true"
                >
                  {isShadowing ? (
                    <Headphones className="h-5 w-5" />
                  ) : (
                    <Repeat className="h-5 w-5" />
                  )}
                </span>

                {/* Task text */}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p
                      className={cn(
                        "text-[15px] font-semibold",
                        task.done ? "text-text-muted line-through" : "text-text",
                      )}
                    >
                      {task.title}
                    </p>
                    {showCampBadge && (
                      <Badge className="h-5 px-2 text-[11px]">
                        {task.campEmoji} {task.campName}
                      </Badge>
                    )}
                  </div>
                  <p className="truncate text-[13px] text-text-muted">
                    {task.subtitle}
                    {task.estimatedMinutes > 0 && ` · ~${task.estimatedMinutes} min`}
                  </p>
                </div>

                {/* Start / Done action */}
                <div className="ml-auto shrink-0">
                  {task.done ? (
                    <Badge variant="green">Done</Badge>
                  ) : (
                    <Button asChild size="md">
                      <Link href={task.href}>
                        Start
                        <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      </Link>
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
