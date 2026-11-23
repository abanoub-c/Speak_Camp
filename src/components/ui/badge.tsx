import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 h-[26px] px-2.5 rounded-[var(--radius-sm)] text-[12px] font-semibold leading-none whitespace-nowrap",
  {
    variants: {
      variant: {
        default: "bg-surface-2 text-text-muted",
        ember: "bg-primary-soft text-primary",
        green: "bg-accent-soft text-accent",
        warning: "bg-warning-soft text-warning",
        danger: "bg-danger-soft text-danger",
        info: "bg-info-soft text-info",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export type CefrLevel = "A1" | "A2" | "B1" | "B2" | "C1" | "C2";

const CEFR_VAR_MAP: Record<CefrLevel, string> = {
  A1: "var(--cefr-a1)",
  A2: "var(--cefr-a2)",
  B1: "var(--cefr-b1)",
  B2: "var(--cefr-b2)",
  C1: "var(--cefr-c1)",
  C2: "var(--cefr-c2)",
};

export interface LevelBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  level: CefrLevel;
}

function LevelBadge({ level, className, style, ...props }: LevelBadgeProps) {
  const token = CEFR_VAR_MAP[level];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 h-[26px] px-2.5 rounded-[var(--radius-sm)] text-[12px] font-semibold leading-none tracking-wide",
        className,
      )}
      style={{
        backgroundColor: `color-mix(in srgb, ${token} 14%, transparent)`,
        color: token,
        ...style,
      }}
      {...props}
    >
      {level}
    </span>
  );
}

export type CampStatus = "draft" | "scheduled" | "active" | "paused" | "completed" | "abandoned";

const STATUS_CONFIG: Record<
  CampStatus,
  { label: string; variant: VariantProps<typeof badgeVariants>["variant"]; dot?: boolean }
> = {
  draft: { label: "Draft", variant: "default" },
  scheduled: { label: "Scheduled", variant: "info" },
  active: { label: "Active", variant: "green", dot: true },
  paused: { label: "Paused", variant: "warning", dot: true },
  completed: { label: "Completed", variant: "ember" },
  abandoned: { label: "Ended early", variant: "danger" },
};

export interface StatusBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  status: CampStatus;
}

function StatusBadge({ status, className, ...props }: StatusBadgeProps) {
  const cfg = STATUS_CONFIG[status];
  return (
    <Badge variant={cfg.variant} className={className} {...props}>
      {cfg.dot && (
        <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      )}
      {cfg.label}
    </Badge>
  );
}

export type MetricTokenKey =
  | "wpm"
  | "pauses"
  | "fillers"
  | "comfort"
  | "grammar"
  | "pron"
  | "structure"
  | "shadow"
  | "lexical";

const METRIC_VAR_MAP: Record<MetricTokenKey, string> = {
  wpm: "var(--m-wpm)",
  pauses: "var(--m-pauses)",
  fillers: "var(--m-fillers)",
  comfort: "var(--m-comfort)",
  grammar: "var(--m-grammar)",
  pron: "var(--m-pron)",
  structure: "var(--m-structure)",
  shadow: "var(--m-shadow)",
  lexical: "var(--m-lexical)",
};

export interface MetricBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  metric: MetricTokenKey;
  label: string;
}

function MetricBadge({ metric, label, className, style, ...props }: MetricBadgeProps) {
  const token = METRIC_VAR_MAP[metric];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 h-[26px] px-2.5 rounded-[var(--radius-sm)] text-[12px] font-semibold leading-none",
        className,
      )}
      style={{
        backgroundColor: `color-mix(in srgb, ${token} 14%, transparent)`,
        color: token,
        ...style,
      }}
      {...props}
    >
      <span
        className="h-2 w-2 rounded-full shrink-0"
        style={{ backgroundColor: token }}
        aria-hidden="true"
      />
      {label}
    </span>
  );
}

export interface DeltaBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  value: number;
  better?: "up" | "down";
  suffix?: string;
}

function DeltaBadge({ value, better = "up", suffix = "%", className, ...props }: DeltaBadgeProps) {
  const isUp = value >= 0;
  const isGood = better === "up" ? isUp : !isUp;
  const arrow = isUp ? "↑" : "↓";
  const formatted = `${arrow} ${Math.abs(value).toFixed(0)}${suffix}`;

  return (
    <Badge
      variant={isGood ? "green" : "danger"}
      className={cn("font-num", className)}
      aria-label={`${isUp ? "Increased" : "Decreased"} by ${Math.abs(value).toFixed(0)}${suffix}`}
      {...props}
    >
      {formatted}
    </Badge>
  );
}

export { Badge, badgeVariants, LevelBadge, StatusBadge, MetricBadge, DeltaBadge };
