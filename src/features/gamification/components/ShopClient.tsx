"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Backpack,
  Coins,
  Eye,
  Flame,
  History,
  Palette,
  Shield,
  Sparkles,
  Store,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { BadgeMedal } from "@/components/gamification/BadgeMedal";
import { ShopItemCard } from "@/components/gamification/ShopItemCard";
import { ThemePreview } from "@/components/gamification/ThemePreview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { useCelebrationStore } from "@/stores/celebration-store";
import type { ShopItemWithOwnership, ThemeKey } from "@/types/domain";
import {
  equipCosmeticAction,
  equipThemeAction,
  purchaseShopItemAction,
} from "../actions";
import { POINTS_REASON_LABELS, POINTS_RULES } from "../points";
import type { ShopPageData } from "../queries";
import { formatRemainingDuration, SKIN_BY_KEY } from "../shop";

export interface ShopClientProps {
  initialData: ShopPageData;
  initialTab?: string;
}

const VALID_TABS = ["themes", "powerups", "ai_credit", "cosmetics", "inventory", "history"] as const;
type ShopTab = (typeof VALID_TABS)[number];

function resolveInitialTab(raw?: string): ShopTab {
  if (!raw) return "themes";
  if ((VALID_TABS as readonly string[]).includes(raw)) return raw as ShopTab;
  if (raw === "powerup") return "powerups";
  if (raw === "cosmetic") return "cosmetics";
  return "themes";
}

function formatLedgerDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function ShopClient({ initialData, initialTab }: ShopClientProps) {
  const router = useRouter();
  const { setTheme } = useTheme();

  const [tab, setTab] = React.useState<ShopTab>(() => resolveInitialTab(initialTab));
  const [balance, setBalance] = React.useState(initialData.pointsBalance);
  const [activeTheme, setActiveTheme] = React.useState<ThemeKey>(initialData.activeTheme);
  const [previewTheme, setPreviewTheme] = React.useState<ThemeKey | null>(null);
  const [confirmItem, setConfirmItem] = React.useState<ShopItemWithOwnership | null>(null);
  const [busySlug, setBusySlug] = React.useState<string | null>(null);

  React.useEffect(() => {
    setBalance(initialData.pointsBalance);
    setActiveTheme(initialData.activeTheme);
    useCelebrationStore.getState().syncLiveStats({
      pointsBalance: initialData.pointsBalance,
      lifetimePoints: initialData.lifetimePoints,
      level: initialData.levelSummary.level,
    });
  }, [
    initialData.pointsBalance,
    initialData.lifetimePoints,
    initialData.levelSummary.level,
    initialData.activeTheme,
  ]);

  // Keep a ref to the user's real equipped theme so live preview cleanup restores it cleanly
  const activeThemeRef = React.useRef(activeTheme);
  activeThemeRef.current = activeTheme;

  // Apply locked-skin live preview directly on <html> without polluting localStorage.
  // Automatically restores the equipped theme on exit, switch, or unmount.
  React.useEffect(() => {
    if (!previewTheme) return;
    document.documentElement.setAttribute("data-theme", previewTheme);
    return () => {
      document.documentElement.setAttribute("data-theme", activeThemeRef.current);
    };
  }, [previewTheme]);

  const themeItems = React.useMemo(
    () => initialData.items.filter((i) => i.kind === "theme"),
    [initialData.items],
  );
  const powerupItems = React.useMemo(
    () => initialData.items.filter((i) => i.kind === "powerup"),
    [initialData.items],
  );
  const aiCreditItems = React.useMemo(
    () => initialData.items.filter((i) => i.kind === "ai_credit"),
    [initialData.items],
  );
  const cosmeticItems = React.useMemo(
    () => initialData.items.filter((i) => i.kind === "cosmetic"),
    [initialData.items],
  );
  const ownedItems = React.useMemo(
    () => initialData.items.filter((i) => i.owned),
    [initialData.items],
  );

  const doublePointsRemaining = formatRemainingDuration(initialData.doublePointsUntil);

  function handlePreviewTheme(themeKey: ThemeKey) {
    setPreviewTheme((prev) => (prev === themeKey ? null : themeKey));
  }

  function handleExitPreview() {
    setPreviewTheme(null);
  }

  async function handleConfirmPurchase() {
    if (!confirmItem) return;
    const target = confirmItem;
    setBusySlug(target.slug);
    const res = await purchaseShopItemAction(target.slug);
    setBusySlug(null);

    if (!res.ok || !res.data) {
      toast.error(res.error ?? "Could not complete purchase.");
      return;
    }

    setBalance(res.data.newBalance);
    useCelebrationStore.getState().syncLiveStats({
      pointsBalance: res.data.newBalance,
      lifetimePoints: initialData.lifetimePoints,
      level: initialData.levelSummary.level,
    });
    setConfirmItem(null);

    // If user purchased a theme, auto-equip it smoothly
    if (target.kind === "theme" && target.payload.themeKey) {
      const skinKey = target.payload.themeKey;
      const equipRes = await equipThemeAction(skinKey);
      if (equipRes.ok) {
        activeThemeRef.current = skinKey;
        setActiveTheme(skinKey);
        setPreviewTheme(null);
        setTheme(skinKey);
        toast.success(`Unlocked & equipped ${target.name}!`);
      } else {
        setPreviewTheme(null);
        toast.success(`Unlocked ${target.name}!`);
      }
    } else if (target.slug === "streak-freeze") {
      toast.success("Streak Freeze armed!", {
        description: `You now hold ${res.data.newQuantity} Streak Freeze${res.data.newQuantity === 1 ? "" : "s"}.`,
      });
    } else if (target.slug === "double-points-24h") {
      toast.success("2× Double Points activated for 24 hours! ⚡");
    } else if (target.kind === "ai_credit") {
      toast.success(`${target.name} added to your inventory!`);
    } else {
      toast.success(`Unlocked ${target.name}! Equip it anytime from Cosmetics or Inventory.`);
    }

    router.refresh();
  }

  async function handleEquipTheme(themeKey: ThemeKey) {
    setBusySlug(`theme-${themeKey}`);
    const res = await equipThemeAction(themeKey);
    setBusySlug(null);

    if (!res.ok) {
      toast.error(res.error ?? "Could not equip skin.");
      return;
    }

    activeThemeRef.current = themeKey;
    setActiveTheme(themeKey);
    setPreviewTheme(null);
    setTheme(themeKey);
    toast.success(`Switched theme to ${SKIN_BY_KEY[themeKey].name}.`);
    router.refresh();
  }

  async function handleToggleCosmetic(item: ShopItemWithOwnership) {
    const slot = item.payload.cosmeticSlot;
    if (!slot) return;
    const nextSlug = item.equipped ? null : item.slug;

    setBusySlug(item.slug);
    const res = await equipCosmeticAction(slot, nextSlug);
    setBusySlug(null);

    if (!res.ok) {
      toast.error(res.error ?? "Could not update cosmetic.");
      return;
    }

    toast.success(nextSlug ? `Equipped ${item.name}!` : `Unequipped ${item.name}.`);
    router.refresh();
  }

  const previewItem = previewTheme
    ? themeItems.find((i) => i.payload.themeKey === previewTheme) ?? null
    : null;

  return (
    <div className="space-y-6">
      {/* Live Theme Preview Banner */}
      {previewTheme && (
        <div
          role="status"
          className="sticky top-[72px] z-20 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-primary/50 bg-surface px-4 py-3 shadow-modal"
        >
          <div className="flex items-center gap-2.5 text-[14px]">
            <Eye className="h-4 w-4 text-primary" aria-hidden="true" />
            <span className="font-semibold text-text">
              Live previewing {SKIN_BY_KEY[previewTheme].name}
            </span>
            <span className="hidden text-[13px] text-text-muted sm:inline">
              — explore how surfaces and accents feel before unlocking.
            </span>
          </div>
          <div className="flex items-center gap-2">
            {previewItem && !previewItem.owned && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={balance < previewItem.price}
                onClick={() => setConfirmItem(previewItem)}
                iconLeft={<Coins className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                {balance >= previewItem.price
                  ? `Unlock · ${previewItem.price.toLocaleString("en-US")} pts`
                  : `Need ${(previewItem.price - balance).toLocaleString("en-US")} more`}
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleExitPreview}
              iconLeft={<X className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Exit preview
            </Button>
          </div>
        </div>
      )}

      {/* Hero Header Card */}
      <Card variant="hero" className="p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-primary-soft text-primary">
                <Store className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <h1 className="font-display text-[28px] font-bold leading-tight text-text sm:text-[30px]">
                Camp Shop
              </h1>
              <BadgeMedal
                label={`Lv ${initialData.levelSummary.level} ${initialData.levelSummary.title}`}
                icon="award"
                tone="trail"
                size="sm"
              />
            </div>
            <p className="max-w-xl text-[14px] text-text-muted">
              Spend points earned from speaking sessions, streaks, goals, and camps on app skins,
              streak protection, AI credits, and profile cosmetics.
            </p>
          </div>

          {/* Spendable Balance + Active Status */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-[var(--radius-md)] border border-border bg-bg-subtle px-4 py-3">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-faint">
                Spendable balance
              </div>
              <div className="mt-1 flex items-center gap-2">
                <Coins className="h-5 w-5 text-warning" strokeWidth={1.75} aria-hidden="true" />
                <span className="font-num text-[32px] font-bold leading-none text-text">
                  {balance.toLocaleString("en-US")}
                </span>
                <span className="text-[13px] font-medium text-text-muted">pts</span>
              </div>
            </div>

            <div className="rounded-[var(--radius-md)] border border-border bg-bg-subtle px-4 py-3">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-faint">
                Lifetime XP
              </div>
              <div className="mt-1 font-num text-[24px] font-bold leading-none text-accent">
                {initialData.lifetimePoints.toLocaleString("en-US")}
              </div>
              <div className="mt-1 text-[11px] text-text-muted">
                {initialData.levelSummary.pointsRemaining} pts to Lv {initialData.levelSummary.nextLevel}
              </div>
            </div>
          </div>
        </div>

        {/* Active power-ups & credits strip */}
        <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-border pt-4">
          <Badge variant={initialData.streakFreezes > 0 ? "info" : "default"} className="font-num">
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            Streak Freezes: {initialData.streakFreezes} / 5
          </Badge>

          {doublePointsRemaining ? (
            <Badge variant="warning" className="font-num">
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              2× Points active · {doublePointsRemaining}
            </Badge>
          ) : (
            <Badge variant="default">
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              2× Points: Inactive
            </Badge>
          )}

          <Badge variant={initialData.aiVoiceCredits > 0 ? "green" : "default"} className="font-num">
            <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
            AI Voice Credits: {initialData.aiVoiceCredits}
          </Badge>

          <Badge variant="ember">
            <Palette className="h-3.5 w-3.5" aria-hidden="true" />
            Equipped: {SKIN_BY_KEY[activeTheme].name}
          </Badge>
        </div>
      </Card>

      {/* Main Shop Tabs */}
      <Tabs value={tab} onValueChange={(v) => setTab(v as ShopTab)}>
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="themes" className="gap-1.5">
            <Palette className="h-3.5 w-3.5" aria-hidden="true" />
            Themes ({themeItems.length})
          </TabsTrigger>
          <TabsTrigger value="powerups" className="gap-1.5">
            <Zap className="h-3.5 w-3.5" aria-hidden="true" />
            Power-ups ({powerupItems.length})
          </TabsTrigger>
          <TabsTrigger value="ai_credit" className="gap-1.5">
            <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
            AI Credits ({aiCreditItems.length})
          </TabsTrigger>
          <TabsTrigger value="cosmetics" className="gap-1.5">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Cosmetics ({cosmeticItems.length})
          </TabsTrigger>
          <TabsTrigger value="inventory" className="gap-1.5">
            <Backpack className="h-3.5 w-3.5" aria-hidden="true" />
            Inventory ({ownedItems.length})
          </TabsTrigger>
          <TabsTrigger value="history" className="gap-1.5">
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            Points History
          </TabsTrigger>
        </TabsList>

        {/* Themes Tab */}
        <TabsContent value="themes" className="mt-5">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {themeItems.map((item) => (
              <ShopItemCard
                key={item.id}
                item={{
                  ...item,
                  equipped: item.payload.themeKey === activeTheme,
                }}
                pointsBalance={balance}
                busy={busySlug === item.slug}
                isPreviewing={Boolean(
                  previewTheme && item.payload.themeKey === previewTheme,
                )}
                onBuy={setConfirmItem}
                onEquipTheme={handleEquipTheme}
                onPreviewTheme={handlePreviewTheme}
              />
            ))}
          </div>
        </TabsContent>

        {/* Power-ups Tab */}
        <TabsContent value="powerups" className="mt-5">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {powerupItems.map((item) => (
              <ShopItemCard
                key={item.id}
                item={item}
                pointsBalance={balance}
                busy={busySlug === item.slug}
                onBuy={setConfirmItem}
              />
            ))}
          </div>
        </TabsContent>

        {/* AI Credits Tab */}
        <TabsContent value="ai_credit" className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {aiCreditItems.map((item) => (
              <ShopItemCard
                key={item.id}
                item={item}
                pointsBalance={balance}
                busy={busySlug === item.slug}
                onBuy={setConfirmItem}
              />
            ))}
          </div>
          <p className="text-[13px] text-text-muted">
            AI Voice Credits are automatically used in the{" "}
            <Link href="/shadowing/ai" className="font-semibold text-primary hover:underline">
              AI 1-Minute Shadowing Studio
            </Link>{" "}
            whenever your 3 free daily generations are used up.
          </p>
        </TabsContent>

        {/* Cosmetics Tab */}
        <TabsContent value="cosmetics" className="mt-5">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {cosmeticItems.map((item) => (
              <ShopItemCard
                key={item.id}
                item={item}
                pointsBalance={balance}
                busy={busySlug === item.slug}
                onBuy={setConfirmItem}
                onToggleCosmetic={handleToggleCosmetic}
              />
            ))}
          </div>
        </TabsContent>

        {/* Inventory Tab */}
        <TabsContent value="inventory" className="mt-5">
          {ownedItems.length === 0 ? (
            <Card className="p-8 text-center">
              <p className="text-[15px] font-semibold text-text">Your backpack is empty</p>
              <p className="mt-1 text-[13px] text-text-muted">
                Earn points by speaking each day, then unlock skins, freezes, and cosmetics here.
              </p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {ownedItems.map((item) => (
                <ShopItemCard
                  key={item.id}
                  item={{
                    ...item,
                    equipped:
                      item.kind === "theme"
                        ? item.payload.themeKey === activeTheme
                        : item.equipped,
                  }}
                  pointsBalance={balance}
                  busy={busySlug === item.slug}
                  onBuy={setConfirmItem}
                  onEquipTheme={handleEquipTheme}
                  onToggleCosmetic={handleToggleCosmetic}
                />
              ))}
            </div>
          )}
        </TabsContent>

        {/* Points History Tab */}
        <TabsContent value="history" className="mt-5 space-y-5">
          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold text-text">Recent Points Ledger</h2>
              <span className="text-[12px] text-text-faint">Last 40 transactions</span>
            </div>

            {initialData.ledger.length === 0 ? (
              <div className="rounded-[var(--radius-md)] border border-dashed border-border bg-bg-subtle p-8 text-center">
                <Coins className="mx-auto h-7 w-7 text-text-faint" aria-hidden="true" />
                <p className="mt-2 text-[14px] font-semibold text-text">No points activity yet</p>
                <p className="mt-1 text-[13px] text-text-muted">
                  Complete a Shadowing, Repeat Talk, or Free Talk session to earn your first points.
                </p>
                <Button variant="primary" size="sm" asChild className="mt-4">
                  <Link href="/today">Go to Today</Link>
                </Button>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {initialData.ledger.map((entry) => {
                  const isEarn = entry.amount > 0;
                  const metaName =
                    typeof entry.metadata.name === "string" ? entry.metadata.name : null;
                  const doubled = entry.metadata.multiplier === 2;
                  const label =
                    entry.reason === "purchase" && metaName
                      ? `Purchased ${metaName}`
                      : POINTS_REASON_LABELS[entry.reason];

                  return (
                    <li
                      key={entry.id}
                      className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={cn(
                            "grid h-8 w-8 shrink-0 place-items-center rounded-full",
                            isEarn
                              ? "bg-accent-soft text-accent"
                              : "bg-primary-soft text-primary",
                          )}
                        >
                          {isEarn ? (
                            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[14px] font-medium text-text">
                            {label}
                            {doubled && (
                              <span className="ml-1.5 rounded bg-warning-soft px-1.5 py-0.5 text-[10px] font-bold text-warning">
                                2×
                              </span>
                            )}
                          </p>
                          <p className="text-[12px] text-text-faint">
                            {formatLedgerDate(entry.created_at)}
                          </p>
                        </div>
                      </div>

                      <span
                        className={cn(
                          "shrink-0 font-num text-[15px] font-bold",
                          isEarn ? "text-accent" : "text-text-muted",
                        )}
                      >
                        {isEarn ? `+${entry.amount}` : entry.amount} pts
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {/* How to Earn Points quick guide */}
          <Card className="p-5">
            <h3 className="mb-3 flex items-center gap-2 text-[15px] font-semibold text-text">
              <Flame className="h-4 w-4 text-primary" aria-hidden="true" />
              How to Earn Points
            </h3>
            <div className="grid grid-cols-1 gap-2.5 text-[13px] sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: "Complete a session", pts: `+${POINTS_RULES.SESSION_COMPLETE} pts` },
                { label: "Each practice minute (cap 60/d)", pts: `+${POINTS_RULES.PER_PRACTICE_MINUTE} pt` },
                { label: "Finish all today's camp tasks", pts: `+${POINTS_RULES.CAMP_TASKS_ALL_DONE} pts` },
                { label: "Hit a metric goal", pts: `+${POINTS_RULES.GOAL_HIT} pts` },
                { label: "New personal best", pts: `+${POINTS_RULES.PERSONAL_BEST} pts` },
                { label: "7 / 30 / 100-day streak", pts: "+50 / +200 / +500" },
                { label: "Complete a camp", pts: `+${POINTS_RULES.CAMP_COMPLETE} pts` },
                { label: "Master a mistake", pts: `+${POINTS_RULES.MISTAKE_MASTERED} pts` },
              ].map((rule) => (
                <div
                  key={rule.label}
                  className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-border bg-bg-subtle px-3 py-2"
                >
                  <span className="text-text-muted">{rule.label}</span>
                  <span className="shrink-0 font-num font-bold text-accent">{rule.pts}</span>
                </div>
              ))}
            </div>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Purchase Confirmation Dialog */}
      <Dialog open={Boolean(confirmItem)} onOpenChange={(open) => !open && setConfirmItem(null)}>
        <DialogContent className="sm:max-w-[440px]">
          {confirmItem && (
            <>
              <DialogHeader>
                <DialogTitle>Confirm Purchase</DialogTitle>
                <DialogDescription>
                  Unlock <strong className="text-text">{confirmItem.name}</strong> using your
                  spendable points balance. Lifetime XP &amp; level never decrease when you spend.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2">
                {confirmItem.kind === "theme" && confirmItem.payload.themeKey && (
                  <ThemePreview themeKey={confirmItem.payload.themeKey} compact />
                )}

                <div className="space-y-2 rounded-[var(--radius-md)] border border-border bg-bg-subtle p-3.5 text-[13px]">
                  <div className="flex items-center justify-between">
                    <span className="text-text-muted">Item price</span>
                    <span className="font-num font-bold text-warning">
                      -{confirmItem.price.toLocaleString("en-US")} pts
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-text-muted">Current balance</span>
                    <span className="font-num font-semibold text-text">
                      {balance.toLocaleString("en-US")} pts
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-border pt-2">
                    <span className="font-semibold text-text">Balance after purchase</span>
                    <span className="font-num font-bold text-accent">
                      {Math.max(0, balance - confirmItem.price).toLocaleString("en-US")} pts
                    </span>
                  </div>
                </div>
              </div>

              <DialogFooter className="gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setConfirmItem(null)}
                  disabled={busySlug === confirmItem.slug}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  loading={busySlug === confirmItem.slug}
                  onClick={handleConfirmPurchase}
                  iconLeft={<Coins className="h-4 w-4" aria-hidden="true" />}
                >
                  Confirm · {confirmItem.price.toLocaleString("en-US")} pts
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
