import * as React from "react";
import { Award, Flame, Shield, Sparkles, Trophy } from "lucide-react";
import { cn } from "@/lib/utils";

export type BadgeMedalIcon = "flame" | "sparkles" | "trophy" | "award" | "shield";
export type BadgeMedalTone = "ember" | "trail" | "warning" | "info";

export interface BadgeMedalProps {
  label: string;
  sublabel?: string;
  icon?: BadgeMedalIcon;
  tone?: BadgeMedalTone;
  size?: "sm" | "md";
  className?: string;
}

const TONE_CLASSES: Record<BadgeMedalTone, string> = {
  ember: "border-primary/30 bg-primary-soft text-primary",
  trail: "border-accent/30 bg-accent-soft text-accent",
  warning: "border-warning/35 bg-warning-soft text-warning",
  info: "border-info/30 bg-info-soft text-info",
};

const ICONS: Record<BadgeMedalIcon, React.ComponentType<{ className?: string; strokeWidth?: number }>> = {
  flame: Flame,
  sparkles: Sparkles,
  trophy: Trophy,
  award: Award,
  shield: Shield,
};

export function BadgeMedal({
  label,
  sublabel,
  icon = "award",
  tone = "ember",
  size = "md",
  className,
}: BadgeMedalProps) {
  const Icon = ICONS[icon];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border font-semibold whitespace-nowrap",
        size === "sm" ? "px-2.5 py-0.5 text-[11px]" : "px-3 py-1 text-[12px]",
        TONE_CLASSES[tone],
        className,
      )}
    >
      <Icon
        className={cn(size === "sm" ? "h-3 w-3" : "h-3.5 w-3.5", "shrink-0")}
        strokeWidth={2}
        aria-hidden="true"
      />
      <span>{label}</span>
      {sublabel && <span className="font-num opacity-80">· {sublabel}</span>}
    </span>
  );
}
