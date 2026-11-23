import * as React from "react";
import Link from "next/link";
import { Coins } from "lucide-react";
import { cn } from "@/lib/utils";

export interface PointsChipProps {
  balance: number;
  className?: string;
}

export function PointsChip({ balance, className }: PointsChipProps) {
  return (
    <Link
      href="/shop"
      title={`Points balance: ${balance}`}
      aria-label={`Points balance: ${balance}. Open Shop`}
      className={cn(
        "inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-[14px] font-semibold text-text transition-colors duration-150 hover:bg-surface-2",
        className,
      )}
    >
      <Coins className="h-4 w-4 text-warning" strokeWidth={1.75} aria-hidden="true" />
      <span className="font-num">{balance.toLocaleString("en-US")}</span>
    </Link>
  );
}
