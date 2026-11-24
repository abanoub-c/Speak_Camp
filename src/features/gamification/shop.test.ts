import { describe, expect, it } from "vitest";
import type { ShopItemRecord } from "@/types/domain";
import {
  formatRemainingDuration,
  mergeShopCatalogWithInventory,
  parseShopItemPayload,
} from "./shop";

describe("features/gamification/shop", () => {
  it("merges free themes, owned skins, active 2x power-up, and streak freezes", () => {
    const items: ShopItemRecord[] = [
      {
        id: "1",
        slug: "theme-midnight",
        name: "Midnight Campfire",
        description: "Default dark",
        kind: "theme",
        price: 0,
        payload: { themeKey: "midnight", mode: "dark", isFree: true },
        sort_order: 10,
        active: true,
      },
      {
        id: "2",
        slug: "theme-forest",
        name: "Forest Canopy",
        description: "Pine green",
        kind: "theme",
        price: 150,
        payload: { themeKey: "forest", mode: "dark" },
        sort_order: 30,
        active: true,
      },
      {
        id: "3",
        slug: "double-points-24h",
        name: "Double Points",
        description: "2x points",
        kind: "powerup",
        price: 180,
        payload: { powerupType: "double_points", durationHours: 24 },
        sort_order: 120,
        active: true,
      },
      {
        id: "4",
        slug: "streak-freeze",
        name: "Streak Freeze",
        description: "Protects streak",
        kind: "powerup",
        price: 120,
        payload: { powerupType: "streak_freeze", maxStack: 5 },
        sort_order: 110,
        active: true,
      },
    ];

    const nowMs = Date.parse("2026-11-24T12:00:00Z");
    const merged = mergeShopCatalogWithInventory(
      items,
      [
        { item_id: "2", quantity: 1, equipped: true, expires_at: null },
        { item_id: "3", quantity: 1, equipped: false, expires_at: "2026-11-25T10:30:00Z" },
      ],
      "forest",
      2,
      nowMs,
    );

    expect(merged[0]).toMatchObject({ slug: "theme-midnight", owned: true, equipped: false });
    expect(merged[1]).toMatchObject({ slug: "theme-forest", owned: true, equipped: true });
    expect(merged[2]).toMatchObject({ slug: "double-points-24h", owned: true, isActiveNow: true });
    expect(merged[3]).toMatchObject({ slug: "streak-freeze", owned: true, quantity: 2 });

    expect(formatRemainingDuration("2026-11-25T10:30:00Z", nowMs)).toBe("22h 30m left");
    expect(formatRemainingDuration("2026-11-24T11:00:00Z", nowMs)).toBeNull();
  });

  it("safely parses shop item payloads", () => {
    expect(
      parseShopItemPayload({
        themeKey: "sakura",
        mode: "light",
        grantAmount: 5,
        cosmeticSlot: "avatar_frame",
        frameStyle: "summit-gold",
      }),
    ).toEqual({
      themeKey: "sakura",
      mode: "light",
      grantAmount: 5,
      cosmeticSlot: "avatar_frame",
      frameStyle: "summit-gold",
    });

    expect(parseShopItemPayload({ themeKey: "invalid-skin" })).toEqual({});
  });
});
