import { cache } from "react";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import {
  FREE_THEMES,
  POINTS_LEDGER_REASONS,
  SHOP_ITEM_KINDS,
  type AvatarFrameStyle,
  type CelebrationStyle,
  type PointsLedgerEntry,
  type PointsLedgerReason,
  type ProfileBadgeStyle,
  type ShopItemKind,
  type ShopItemRecord,
  type ShopItemWithOwnership,
  type ThemeKey,
} from "@/types/domain";
import { getLevelSummary, type LevelSummary } from "./levels";
import { mergeShopCatalogWithInventory, parseShopItemPayload } from "./shop";

type ShopItemRow = Database["public"]["Tables"]["shop_items"]["Row"];
type PointsLedgerRow = Database["public"]["Tables"]["points_ledger"]["Row"];

function toShopKind(value: string): ShopItemKind {
  return (SHOP_ITEM_KINDS as readonly string[]).includes(value)
    ? (value as ShopItemKind)
    : "cosmetic";
}

function toLedgerReason(value: string): PointsLedgerReason {
  return (POINTS_LEDGER_REASONS as readonly string[]).includes(value)
    ? (value as PointsLedgerReason)
    : "adjustment";
}

function mapShopItemRow(row: ShopItemRow): ShopItemRecord {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    kind: toShopKind(row.kind),
    price: row.price,
    payload: parseShopItemPayload(row.payload),
    sort_order: row.sort_order,
    active: row.active,
  };
}

function mapLedgerRow(row: PointsLedgerRow): PointsLedgerEntry {
  const metadata =
    row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
      ? (row.metadata as Record<string, unknown>)
      : {};
  return {
    id: row.id,
    user_id: row.user_id,
    amount: row.amount,
    reason: toLedgerReason(row.reason),
    ref_id: row.ref_id,
    metadata,
    created_at: row.created_at,
  };
}

export interface UserEquippedState {
  ownedThemes: ThemeKey[];
  doublePointsUntil: string | null;
  aiVoiceCredits: number;
  deepReportCredits: number;
  topicPackCredits: number;
  equippedAvatarFrame: AvatarFrameStyle | null;
  equippedProfileBadge: ProfileBadgeStyle | null;
  equippedCelebration: CelebrationStyle | null;
}

export const getUserEquippedAndCredits = cache(async (userId: string): Promise<UserEquippedState> => {
  const fallback: UserEquippedState = {
    ownedThemes: [...FREE_THEMES],
    doublePointsUntil: null,
    aiVoiceCredits: 0,
    deepReportCredits: 0,
    topicPackCredits: 0,
    equippedAvatarFrame: null,
    equippedProfileBadge: null,
    equippedCelebration: null,
  };

  if (!isSupabaseConfigured()) return fallback;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_inventory")
    .select("quantity, equipped, expires_at, shop_items(slug, kind, payload)")
    .eq("user_id", userId);

  if (error || !data) return fallback;

  const ownedThemes = new Set<ThemeKey>(FREE_THEMES);
  const nowMs = Date.now();
  let doublePointsUntil: string | null = null;
  let aiVoiceCredits = 0;
  let deepReportCredits = 0;
  let topicPackCredits = 0;
  let equippedAvatarFrame: AvatarFrameStyle | null = null;
  let equippedProfileBadge: ProfileBadgeStyle | null = null;
  let equippedCelebration: CelebrationStyle | null = null;

  for (const row of data) {
    const itemRaw = Array.isArray(row.shop_items) ? row.shop_items[0] : row.shop_items;
    if (!itemRaw) continue;
    const payload = parseShopItemPayload(itemRaw.payload);

    if (itemRaw.kind === "theme" && row.quantity > 0 && payload.themeKey) {
      ownedThemes.add(payload.themeKey);
    }

    if (itemRaw.slug === "double-points-24h" && row.expires_at) {
      const expMs = Date.parse(row.expires_at);
      if (Number.isFinite(expMs) && expMs > nowMs) {
        doublePointsUntil = row.expires_at;
      }
    }

    if (itemRaw.slug === "ai-voice-credits-5") {
      aiVoiceCredits = Math.max(0, row.quantity);
    } else if (itemRaw.slug === "deep-feedback-report") {
      deepReportCredits = Math.max(0, row.quantity);
    } else if (itemRaw.slug === "ai-topic-pack") {
      topicPackCredits = Math.max(0, row.quantity);
    }

    if (itemRaw.kind === "cosmetic" && row.quantity > 0 && row.equipped) {
      if (payload.cosmeticSlot === "avatar_frame" && payload.frameStyle) {
        equippedAvatarFrame = payload.frameStyle;
      } else if (payload.cosmeticSlot === "profile_badge" && payload.badgeStyle) {
        equippedProfileBadge = payload.badgeStyle;
      } else if (payload.cosmeticSlot === "celebration" && payload.celebrationStyle) {
        equippedCelebration = payload.celebrationStyle;
      }
    }
  }

  return {
    ownedThemes: Array.from(ownedThemes),
    doublePointsUntil,
    aiVoiceCredits,
    deepReportCredits,
    topicPackCredits,
    equippedAvatarFrame,
    equippedProfileBadge,
    equippedCelebration,
  };
});

export interface ShopPageData {
  pointsBalance: number;
  lifetimePoints: number;
  levelSummary: LevelSummary;
  activeTheme: ThemeKey;
  streakFreezes: number;
  doublePointsUntil: string | null;
  aiVoiceCredits: number;
  items: ShopItemWithOwnership[];
  ledger: PointsLedgerEntry[];
}

export const getShopPageData = cache(
  async (
    userId: string,
    activeTheme: ThemeKey,
    pointsBalance: number,
    lifetimePoints: number,
    streakFreezes: number,
  ): Promise<ShopPageData> => {
    const levelSummary = getLevelSummary(lifetimePoints);

    if (!isSupabaseConfigured()) {
      return {
        pointsBalance,
        lifetimePoints,
        levelSummary,
        activeTheme,
        streakFreezes,
        doublePointsUntil: null,
        aiVoiceCredits: 0,
        items: [],
        ledger: [],
      };
    }

    const supabase = await createClient();
    const [itemsRes, inventoryRes, ledgerRes] = await Promise.all([
      supabase
        .from("shop_items")
        .select("*")
        .eq("active", true)
        .order("sort_order", { ascending: true }),
      supabase
        .from("user_inventory")
        .select("item_id, quantity, equipped, expires_at")
        .eq("user_id", userId),
      supabase
        .from("points_ledger")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(40),
    ]);

    const catalog = (itemsRes.data ?? []).map(mapShopItemRow);
    const merged = mergeShopCatalogWithInventory(
      catalog,
      inventoryRes.data ?? [],
      activeTheme,
      streakFreezes,
    );

    const doubleItem = merged.find((item) => item.slug === "double-points-24h");
    const aiVoiceItem = merged.find((item) => item.slug === "ai-voice-credits-5");

    return {
      pointsBalance,
      lifetimePoints,
      levelSummary,
      activeTheme,
      streakFreezes,
      doublePointsUntil: doubleItem?.isActiveNow ? doubleItem.expiresAt : null,
      aiVoiceCredits: aiVoiceItem?.quantity ?? 0,
      items: merged,
      ledger: (ledgerRes.data ?? []).map(mapLedgerRow),
    };
  },
);
