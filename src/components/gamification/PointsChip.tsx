import * as React from "react";
import Link from "next/link";
import { Coins } from "lucide-react";
import { cn } from "@/lib/utils";

export interface PointsChipProps {
  balance: number;
  doubleActive?: boolean;
  className?: string;
}

export function PointsChip({ balance, doubleActive = false, className }: PointsChipProps) {
  return (
    <Link
      href="/shop"
      title={
        doubleActive
          ? `Points balance: ${balance} (2× Double Points active!)`
          : `Points balance: ${balance}`
      }
      aria-label={`Points balance: ${balance}${doubleActive ? ", double points active" : ""}. Open Shop`}
      className={cn(
        "inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-[14px] font-semibold text-text transition-colors duration-150 hover:bg-surface-2",
        doubleActive && "border-warning/45",
        className,
      )}
    >
      <Coins className="h-4 w-4 text-warning" strokeWidth={1.75} aria-hidden="true" />
      <span className="font-num">{balance.toLocaleString("en-US")}</span>
      {doubleActive && (
        <span className="rounded bg-warning-soft px-1 py-0.5 font-num text-[10px] font-bold leading-none text-warning">
          2×
        </span>
      )}
    </Link>
  );
}
