"use client";

import * as React from "react";
import {
  Check,
  Coins,
  Eye,
  Flame,
  Lock,
  Shield,
  Sparkles,
  Wand2,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  formatRemainingDuration,
  getAvatarFrameClass,
  PROFILE_BADGE_META,
} from "@/features/gamification/shop";
import { cn } from "@/lib/utils";
import type { ShopItemWithOwnership, ThemeKey } from "@/types/domain";
import { BadgeMedal } from "./BadgeMedal";
import { ThemePreview } from "./ThemePreview";

export interface ShopItemCardProps {
  item: ShopItemWithOwnership;
  pointsBalance: number;
  busy?: boolean;
  isPreviewing?: boolean;
  onBuy: (item: ShopItemWithOwnership) => void;
  onEquipTheme?: (themeKey: ThemeKey) => void;
  onPreviewTheme?: (themeKey: ThemeKey) => void;
  onToggleCosmetic?: (item: ShopItemWithOwnership) => void;
}

function renderItemArtwork(item: ShopItemWithOwnership) {
  if (item.kind === "theme" && item.payload.themeKey) {
    return <ThemePreview themeKey={item.payload.themeKey} />;
  }

  if (item.kind === "powerup") {
    const isFreeze = item.payload.powerupType === "streak_freeze";
    return (
      <div
        className={cn(
          "flex h-36 flex-col items-center justify-center gap-2 rounded-[var(--radius-md)] border border-border bg-bg-subtle p-4",
          isFreeze ? "text-info" : "text-warning",
        )}
      >
        <div
          className={cn(
            "grid h-14 w-14 place-items-center rounded-full border",
            isFreeze
              ? "border-info/35 bg-info-soft text-info"
              : "border-warning/35 bg-warning-soft text-warning",
          )}
        >
          {isFreeze ? (
            <Shield className="h-7 w-7" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Zap className="h-7 w-7" strokeWidth={1.75} aria-hidden="true" />
          )}
        </div>
        <span className="font-num text-[12px] font-semibold uppercase tracking-[0.06em] text-text-muted">
          {isFreeze ? "Auto Streak Protection" : "2× Points Multiplier"}
        </span>
      </div>
    );
  }

  if (item.kind === "ai_credit") {
    return (
      <div className="flex h-36 flex-col items-center justify-center gap-2 rounded-[var(--radius-md)] border border-border bg-bg-subtle p-4">
        <div className="grid h-14 w-14 place-items-center rounded-full border border-accent/35 bg-accent-soft text-accent">
          <Wand2 className="h-7 w-7" strokeWidth={1.75} aria-hidden="true" />
        </div>
        <span className="font-num text-[12px] font-semibold uppercase tracking-[0.06em] text-text-muted">
          +{item.payload.grantAmount ?? 1} AI Credit{(item.payload.grantAmount ?? 1) === 1 ? "" : "s"}
        </span>
      </div>
    );
  }

  // Cosmetics preview
  if (item.payload.cosmeticSlot === "avatar_frame" && item.payload.frameStyle) {
    return (
      <div className="flex h-36 flex-col items-center justify-center gap-2.5 rounded-[var(--radius-md)] border border-border bg-bg-subtle p-4">
        <div
          className={cn(
            "grid h-14 w-14 place-items-center rounded-full bg-avatar-gradient font-display text-[18px] font-bold text-text",
            getAvatarFrameClass(item.payload.frameStyle),
          )}
        >
          SC
        </div>
        <span className="text-[12px] font-medium text-text-muted">Avatar Frame</span>
      </div>
    );
  }

  if (item.payload.cosmeticSlot === "profile_badge" && item.payload.badgeStyle) {
    const meta = PROFILE_BADGE_META[item.payload.badgeStyle];
    return (
      <div className="flex h-36 flex-col items-center justify-center gap-3 rounded-[var(--radius-md)] border border-border bg-bg-subtle p-4">
        <BadgeMedal
          label={meta.label}
          icon={item.payload.icon === "sparkles" ? "sparkles" : "flame"}
          tone={meta.variant === "ember" ? "ember" : "info"}
        />
        <span className="text-[12px] font-medium text-text-muted">Profile Medal</span>
      </div>
    );
  }

  return (
    <div className="flex h-36 flex-col items-center justify-center gap-2 rounded-[var(--radius-md)] border border-border bg-bg-subtle p-4">
      <div className="grid h-14 w-14 place-items-center rounded-full border border-primary/35 bg-primary-soft text-primary">
        <Sparkles className="h-7 w-7" strokeWidth={1.75} aria-hidden="true" />
      </div>
      <span className="text-[12px] font-medium text-text-muted">Celebration Effect</span>
    </div>
  );
}

export function ShopItemCard({
  item,
  pointsBalance,
  busy = false,
  isPreviewing = false,
  onBuy,
  onEquipTheme,
  onPreviewTheme,
  onToggleCosmetic,
}: ShopItemCardProps) {
  const canAfford = pointsBalance >= item.price;
  const maxStack = item.payload.maxStack ?? 5;
  const isStreakFreezeMaxed =
    item.slug === "streak-freeze" && item.quantity >= maxStack;
  const remainingText = item.isActiveNow ? formatRemainingDuration(item.expiresAt) : null;

  const isOneTimeUnlock = item.kind === "theme" || item.kind === "cosmetic";

  return (
    <Card
      className={cn(
        "flex h-full flex-col justify-between gap-4 p-5 transition-colors",
        item.equipped && "border-primary/60",
        isPreviewing && "border-accent",
      )}
    >
      <div className="space-y-3.5">
        {renderItemArtwork(item)}

        <div className="space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-[16px] font-semibold leading-snug text-text">{item.name}</h3>

            {item.equipped ? (
              <Badge variant="green" className="shrink-0">
                <Check className="h-3 w-3" aria-hidden="true" />
                Equipped
              </Badge>
            ) : item.isActiveNow && remainingText ? (
              <Badge variant="warning" className="shrink-0 font-num">
                <Flame className="h-3 w-3" aria-hidden="true" />
                {remainingText}
              </Badge>
            ) : item.owned && !isOneTimeUnlock ? (
              <Badge variant="info" className="shrink-0 font-num">
                Owned: {item.quantity}
              </Badge>
            ) : item.owned ? (
              <Badge variant="default" className="shrink-0">
                Owned
              </Badge>
            ) : item.price === 0 ? (
              <Badge variant="green" className="shrink-0">
                Free
              </Badge>
            ) : (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-surface-2 px-2.5 py-0.5 font-num text-[12px] font-semibold text-text">
                <Coins className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
                {item.price.toLocaleString("en-US")}
              </span>
            )}
          </div>

          <p className="text-[13px] leading-relaxed text-text-muted">{item.description}</p>
        </div>
      </div>

      {/* Footer actions */}
      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3.5">
        {/* Theme actions */}
        {item.kind === "theme" && item.payload.themeKey && (
          <>
            {item.owned ? (
              <Button
                type="button"
                variant={item.equipped ? "secondary" : "primary"}
                size="sm"
                className="flex-1"
                disabled={item.equipped || busy}
                loading={busy}
                onClick={() => onEquipTheme?.(item.payload.themeKey!)}
              >
                {item.equipped ? "Equipped" : "Equip skin"}
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant={isPreviewing ? "secondary" : "outline"}
                  size="sm"
                  onClick={() => onPreviewTheme?.(item.payload.themeKey!)}
                  iconLeft={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  {isPreviewing ? "Previewing" : "Preview"}
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  className="flex-1"
                  disabled={!canAfford || busy}
                  loading={busy}
                  onClick={() => onBuy(item)}
                  iconLeft={
                    canAfford ? (
                      <Coins className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    )
                  }
                >
                  {canAfford
                    ? `Buy · ${item.price.toLocaleString("en-US")}`
                    : `Need ${(item.price - pointsBalance).toLocaleString("en-US")} more`}
                </Button>
              </>
            )}
          </>
        )}

        {/* Cosmetic actions */}
        {item.kind === "cosmetic" && (
          <>
            {item.owned ? (
              <Button
                type="button"
                variant={item.equipped ? "secondary" : "primary"}
                size="sm"
                className="flex-1"
                disabled={busy}
                loading={busy}
                onClick={() => onToggleCosmetic?.(item)}
              >
                {item.equipped ? "Unequip" : "Equip"}
              </Button>
            ) : (
              <Button
                type="button"
                variant="primary"
                size="sm"
                className="flex-1"
                disabled={!canAfford || busy}
                loading={busy}
                onClick={() => onBuy(item)}
                iconLeft={
                  canAfford ? (
                    <Coins className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  )
                }
              >
                {canAfford
                  ? `Buy · ${item.price.toLocaleString("en-US")} pts`
                  : `Need ${(item.price - pointsBalance).toLocaleString("en-US")} more`}
              </Button>
            )}
          </>
        )}

        {/* Consumables (Power-ups & AI Credits) */}
        {(item.kind === "powerup" || item.kind === "ai_credit") && (
          <Button
            type="button"
            variant={canAfford && !isStreakFreezeMaxed ? "primary" : "secondary"}
            size="sm"
            className="flex-1"
            disabled={!canAfford || isStreakFreezeMaxed || busy}
            loading={busy}
            onClick={() => onBuy(item)}
            iconLeft={
              isStreakFreezeMaxed ? (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              ) : canAfford ? (
                <Coins className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              )
            }
          >
            {isStreakFreezeMaxed
              ? `Max held (${maxStack}/${maxStack})`
              : canAfford
                ? item.slug === "double-points-24h" && item.isActiveNow
                  ? `Extend +24h · ${item.price.toLocaleString("en-US")}`
                  : `Buy · ${item.price.toLocaleString("en-US")} pts`
                : `Need ${(item.price - pointsBalance).toLocaleString("en-US")} more`}
          </Button>
        )}
      </div>
    </Card>
  );
}
