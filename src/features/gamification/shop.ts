import {
  ALL_THEMES,
  FREE_THEMES,
  type AvatarFrameStyle,
  type CelebrationStyle,
  type CosmeticSlot,
  type ProfileBadgeStyle,
  type ShopItemKind,
  type ShopItemPayload,
  type ShopItemRecord,
  type ShopItemWithOwnership,
  type ThemeKey,
} from "@/types/domain";

export interface SkinMeta {
  key: ThemeKey;
  slug: string;
  name: string;
  subtitle: string;
  mode: "dark" | "light";
  isFree: boolean;
  defaultPrice: number;
}

/**
 * Complete catalog of SpeakCamp's 7 skins (2 free + 5 Shop unlockables) from `docs/02_DESIGN_SYSTEM.md §2.5`.
 */
export const SKIN_CATALOG: readonly SkinMeta[] = [
  {
    key: "midnight",
    slug: "theme-midnight",
    name: "Midnight Campfire",
    subtitle: "Default dark · warm ember glow",
    mode: "dark",
    isFree: true,
    defaultPrice: 0,
  },
  {
    key: "daybreak",
    slug: "theme-daybreak",
    name: "Daybreak",
    subtitle: "Crisp sunlit paper · warm ember",
    mode: "light",
    isFree: true,
    defaultPrice: 0,
  },
  {
    key: "desert-sun",
    slug: "theme-desert-sun",
    name: "Desert Sun",
    subtitle: "Warm sand light · terracotta primary",
    mode: "light",
    isFree: false,
    defaultPrice: 1100,
  },
  {
    key: "forest",
    slug: "theme-forest",
    name: "Forest Canopy",
    subtitle: "Deep pine dark · fresh moss accent",
    mode: "dark",
    isFree: false,
    defaultPrice: 1400,
  },
  {
    key: "ocean",
    slug: "theme-ocean",
    name: "Ocean Depths",
    subtitle: "Abyssal navy dark · luminous teal",
    mode: "dark",
    isFree: false,
    defaultPrice: 1750,
  },
  {
    key: "sakura",
    slug: "theme-sakura",
    name: "Sakura Blossom",
    subtitle: "Soft pink light · cherry rose accent",
    mode: "light",
    isFree: false,
    defaultPrice: 2100,
  },
  {
    key: "neon-night",
    slug: "theme-neon-night",
    name: "Neon Night",
    subtitle: "Obsidian dark · electric cyan & magenta",
    mode: "dark",
    isFree: false,
    defaultPrice: 2600,
  },
] as const;

export const SKIN_BY_KEY: Record<ThemeKey, SkinMeta> = Object.fromEntries(
  SKIN_CATALOG.map((skin) => [skin.key, skin]),
) as Record<ThemeKey, SkinMeta>;

export function isFreeTheme(theme: string): boolean {
  return (FREE_THEMES as readonly string[]).includes(theme);
}

export function isValidThemeKey(theme: string): theme is ThemeKey {
  return (ALL_THEMES as readonly string[]).includes(theme);
}

export function getThemeSlug(themeKey: ThemeKey): string {
  return `theme-${themeKey}`;
}

export function parseShopItemPayload(raw: unknown): ShopItemPayload {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const obj = raw as Record<string, unknown>;
  const payload: ShopItemPayload = {};

  if (typeof obj.themeKey === "string" && isValidThemeKey(obj.themeKey)) {
    payload.themeKey = obj.themeKey;
  }
  if (obj.mode === "dark" || obj.mode === "light") {
    payload.mode = obj.mode;
  }
  if (typeof obj.isFree === "boolean") {
    payload.isFree = obj.isFree;
  }
  if (obj.powerupType === "streak_freeze" || obj.powerupType === "double_points") {
    payload.powerupType = obj.powerupType;
  }
  if (typeof obj.maxStack === "number" && Number.isFinite(obj.maxStack)) {
    payload.maxStack = obj.maxStack;
  }
  if (typeof obj.durationHours === "number" && Number.isFinite(obj.durationHours)) {
    payload.durationHours = obj.durationHours;
  }
  if (
    obj.creditKind === "tts" ||
    obj.creditKind === "deep_report" ||
    obj.creditKind === "topic_pack"
  ) {
    payload.creditKind = obj.creditKind;
  }
  if (typeof obj.grantAmount === "number" && Number.isFinite(obj.grantAmount)) {
    payload.grantAmount = obj.grantAmount;
  }
  if (
    obj.cosmeticSlot === "avatar_frame" ||
    obj.cosmeticSlot === "profile_badge" ||
    obj.cosmeticSlot === "celebration"
  ) {
    payload.cosmeticSlot = obj.cosmeticSlot as CosmeticSlot;
  }
  if (
    obj.frameStyle === "ember-glow" ||
    obj.frameStyle === "trail-crown" ||
    obj.frameStyle === "summit-gold"
  ) {
    payload.frameStyle = obj.frameStyle as AvatarFrameStyle;
  }
  if (obj.badgeStyle === "campfire-keeper" || obj.badgeStyle === "fluency-spark") {
    payload.badgeStyle = obj.badgeStyle as ProfileBadgeStyle;
  }
  if (obj.celebrationStyle === "fireflies") {
    payload.celebrationStyle = obj.celebrationStyle as CelebrationStyle;
  }
  if (typeof obj.icon === "string") {
    payload.icon = obj.icon;
  }

  return payload;
}

export interface InventoryLookupEntry {
  item_id: string;
  quantity: number;
  equipped: boolean;
  expires_at: string | null;
}

/**
 * Merges the global `shop_items` catalog with a user's `user_inventory` rows and
 * active `profiles.theme` to compute ownership, active power-ups, and equipped badges.
 */
export function mergeShopCatalogWithInventory(
  items: readonly ShopItemRecord[],
  inventory: readonly InventoryLookupEntry[],
  activeTheme: ThemeKey,
  streakFreezesCount: number,
  nowMs: number = Date.now(),
): ShopItemWithOwnership[] {
  const invByItemId = new Map<string, InventoryLookupEntry>(
    inventory.map((entry) => [entry.item_id, entry]),
  );

  return items.map((item) => {
    const inv = invByItemId.get(item.id);
    const isFreeSkin =
      item.kind === "theme" &&
      Boolean(item.payload.isFree || (item.payload.themeKey && isFreeTheme(item.payload.themeKey)));

    const quantity =
      item.slug === "streak-freeze"
        ? Math.max(streakFreezesCount, inv?.quantity ?? 0)
        : isFreeSkin
          ? 1
          : (inv?.quantity ?? 0);

    const owned = isFreeSkin || quantity > 0;
    const expiresAt = inv?.expires_at ?? null;
    const isActiveNow =
      expiresAt !== null && Number.isFinite(Date.parse(expiresAt)) && Date.parse(expiresAt) > nowMs;

    const equipped =
      item.kind === "theme"
        ? item.payload.themeKey === activeTheme
        : Boolean(inv?.equipped && owned);

    return {
      ...item,
      owned,
      quantity,
      equipped,
      expiresAt,
      isActiveNow,
    };
  });
}

export function formatRemainingDuration(expiresAt: string | null, nowMs: number = Date.now()): string | null {
  if (!expiresAt) return null;
  const endMs = Date.parse(expiresAt);
  if (!Number.isFinite(endMs) || endMs <= nowMs) return null;
  const diffMin = Math.ceil((endMs - nowMs) / 60_000);
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hours <= 0) return `${mins}m left`;
  if (mins === 0) return `${hours}h left`;
  return `${hours}h ${mins}m left`;
}

export const SHOP_KIND_LABELS: Record<ShopItemKind, string> = {
  theme: "Themes",
  powerup: "Power-ups",
  ai_credit: "AI Credits",
  cosmetic: "Cosmetics",
};

/**
 * Returns token-driven ring classes for equipped avatar frame cosmetics.
 */
export function getAvatarFrameClass(frame: AvatarFrameStyle | null | undefined): string {
  switch (frame) {
    case "ember-glow":
      return "ring-2 ring-primary ring-offset-2 ring-offset-bg shadow-[0_0_14px_var(--primary-soft)]";
    case "trail-crown":
      return "ring-2 ring-accent ring-offset-2 ring-offset-bg shadow-[0_0_14px_var(--accent-soft)]";
    case "summit-gold":
      return "ring-2 ring-warning ring-offset-2 ring-offset-bg shadow-[0_0_16px_var(--warning-soft)]";
    default:
      return "";
  }
}

export const PROFILE_BADGE_META: Record<
  ProfileBadgeStyle,
  { label: string; shortLabel: string; variant: "ember" | "info" }
> = {
  "campfire-keeper": {
    label: "Campfire Keeper",
    shortLabel: "Keeper",
    variant: "ember",
  },
  "fluency-spark": {
    label: "Fluency Spark",
    shortLabel: "Spark",
    variant: "info",
  },
};
