import * as React from "react";
import Link from "next/link";
import { ArrowUpRight, GraduationCap, Headphones, Mic, Repeat, Wrench } from "lucide-react";

const QUICK_START_ITEMS = [
  {
    href: "/practice/free-talk",
    title: "Free Talk",
    subtitle: "Record 1 min & get instant CAF evaluation",
    icon: Mic,
    token: "var(--primary)",
  },
  {
    href: "/shadowing",
    title: "Shadowing",
    subtitle: "Videos A1–C2 or AI 1-minute voice",
    icon: Headphones,
    token: "var(--m-shadow)",
  },
  {
    href: "/repeat-talk",
    title: "Repeat Talk",
    subtitle: "4/3/2 fluency rounds by category",
    icon: Repeat,
    token: "var(--m-wpm)",
  },
  {
    href: "/fix-mistakes",
    title: "Fix mistakes",
    subtitle: "Pick one recurring problem and drill it",
    icon: Wrench,
    token: "var(--m-grammar)",
  },
  {
    href: "/level-test",
    title: "Level Test",
    subtitle: "Verify your CEFR level & score (0–100)",
    icon: GraduationCap,
    token: "var(--cefr-b2)",
  },
] as const;

export interface QuickStartGridProps {
  mistakeSummary?: {
    activeCount: number;
    topMistake: { id: string; title: string } | null;
  };
}

export function QuickStartGrid({ mistakeSummary }: QuickStartGridProps = {}) {
  const fixSubtitle =
    mistakeSummary && mistakeSummary.activeCount > 0 && mistakeSummary.topMistake
      ? `${mistakeSummary.activeCount} active · Top: ${mistakeSummary.topMistake.title}`
      : "Pick one recurring problem and drill it";

  return (
    <section aria-label="Quick start free practice" className="space-y-3">
      <h2 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-text-muted">
        Quick start
      </h2>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {QUICK_START_ITEMS.map((item) => {
          const Icon = item.icon;
          const subtitle = item.href === "/fix-mistakes" ? fixSubtitle : item.subtitle;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="group flex flex-col justify-between rounded-[var(--radius-lg)] border border-border bg-surface p-5 shadow-card transition-all duration-150 hover:-translate-y-0.5 hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <div className="flex items-start justify-between gap-2">
                <span
                  className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)]"
                  style={{
                    backgroundColor: `color-mix(in srgb, ${item.token} 16%, transparent)`,
                    color: item.token,
                  }}
                  aria-hidden="true"
                >
                  <Icon className="h-5 w-5" strokeWidth={1.75} />
                </span>
                <ArrowUpRight
                  className="h-4 w-4 text-text-faint transition-colors group-hover:text-primary"
                  aria-hidden="true"
                />
              </div>

              <div className="mt-4">
                <p className="text-[16px] font-bold text-text">{item.title}</p>
                <p className="mt-0.5 line-clamp-2 text-[13px] text-text-muted">{subtitle}</p>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
