"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { CosmeticSlot, ThemeKey } from "@/types/domain";
import { equipCosmeticSchema, equipThemeSchema, purchaseShopItemSchema } from "./schemas";
import { getThemeSlug, isFreeTheme, parseShopItemPayload } from "./shop";

export interface GamificationActionResult<T = undefined> {
  ok: boolean;
  data?: T;
  error?: string;
}

export interface PurchaseResultData {
  slug: string;
  kind: string;
  pricePaid: number;
  newBalance: number;
  newQuantity: number;
  expiresAt: string | null;
}

/**
 * Purchases a Shop item atomically via the server-only `purchase_shop_item` Postgres RPC.
 */
export async function purchaseShopItemAction(
  slug: string,
): Promise<GamificationActionResult<PurchaseResultData>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }

  const parsed = purchaseShopItemSchema.safeParse({ slug });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid shop item." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: "Please sign in to make a purchase." };
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return { ok: false, error: "Server configuration missing SUPABASE_SERVICE_ROLE_KEY." };
  }

  const { data, error } = await admin.rpc("purchase_shop_item", {
    p_user_id: user.id,
    p_item_slug: parsed.data.slug,
  });

  if (error) {
    const msg = error.message || "";
    if (msg.includes("INSUFFICIENT_POINTS")) {
      return { ok: false, error: "Not enough points yet — keep practicing to earn more!" };
    }
    if (msg.includes("ALREADY_OWNED")) {
      return { ok: false, error: "You already own this item." };
    }
    if (msg.includes("MAX_STACK_REACHED")) {
      return { ok: false, error: "You already hold the maximum number of Streak Freezes (5)." };
    }
    if (msg.includes("ITEM_NOT_FOUND")) {
      return { ok: false, error: "This item is no longer available in the shop." };
    }
    return { ok: false, error: msg || "Could not complete purchase." };
  }

  const row = Array.isArray(data) ? data[0] : null;
  if (!row) {
    return { ok: false, error: "Purchase did not return confirmation." };
  }

  revalidatePath("/", "layout");
  revalidatePath("/shop");
  revalidatePath("/today");
  revalidatePath("/profile");
  revalidatePath("/shadowing/ai");

  return {
    ok: true,
    data: {
      slug: row.slug,
      kind: row.kind,
      pricePaid: row.price_paid,
      newBalance: row.new_balance,
      newQuantity: row.new_quantity,
      expiresAt: row.expires_at,
    },
  };
}

/**
 * Equips an owned (or free) theme skin, updating both `profiles.theme` and `user_inventory.equipped`.
 */
export async function equipThemeAction(
  themeKey: ThemeKey,
): Promise<GamificationActionResult<{ themeKey: ThemeKey }>> {
  if (!isSupabaseConfigured()) {
    return { ok: true, data: { themeKey } };
  }

  const parsed = equipThemeSchema.safeParse({ themeKey });
  if (!parsed.success) {
    return { ok: false, error: "Unsupported theme skin." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: "Please sign in to equip a theme." };
  }

  const slug = getThemeSlug(parsed.data.themeKey);
  const free = isFreeTheme(parsed.data.themeKey);

  // Verify ownership if not a free theme
  if (!free) {
    const { data: invRow } = await supabase
      .from("user_inventory")
      .select("id, quantity, shop_items!inner(slug)")
      .eq("user_id", user.id)
      .eq("shop_items.slug", slug)
      .gt("quantity", 0)
      .maybeSingle();

    if (!invRow) {
      return { ok: false, error: "Unlock this skin in the Shop before equipping it." };
    }
  }

  const { error: profileError } = await supabase
    .from("profiles")
    .update({ theme: parsed.data.themeKey })
    .eq("id", user.id);

  if (profileError) {
    return { ok: false, error: profileError.message || "Could not update theme." };
  }

  // Sync `equipped` flag across theme items in user_inventory via admin client
  try {
    const admin = createAdminClient();
    const { data: themeItems } = await admin
      .from("shop_items")
      .select("id, slug")
      .eq("kind", "theme");

    const allThemeIds = (themeItems ?? []).map((t) => t.id);
    const targetItem = (themeItems ?? []).find((t) => t.slug === slug);

    if (allThemeIds.length > 0) {
      await admin
        .from("user_inventory")
        .update({ equipped: false })
        .eq("user_id", user.id)
        .in("item_id", allThemeIds);
    }

    if (targetItem) {
      await admin
        .from("user_inventory")
        .update({ equipped: true })
        .eq("user_id", user.id)
        .eq("item_id", targetItem.id);
    }
  } catch {
    // Non-fatal: `profiles.theme` is the primary source of truth.
  }

  revalidatePath("/", "layout");
  revalidatePath("/shop");
  revalidatePath("/profile");
  return { ok: true, data: { themeKey: parsed.data.themeKey } };
}

/**
 * Equips or unequips a cosmetic item within its slot (`avatar_frame`, `profile_badge`, `celebration`).
 */
export async function equipCosmeticAction(
  slot: CosmeticSlot,
  slug: string | null,
): Promise<GamificationActionResult<{ slot: CosmeticSlot; slug: string | null }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }

  const parsed = equipCosmeticSchema.safeParse({ slot, slug });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid cosmetic selection." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: "Please sign in first." };
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return { ok: false, error: "Server configuration missing SUPABASE_SERVICE_ROLE_KEY." };
  }

  const { data: allCosmetics } = await admin
    .from("shop_items")
    .select("id, slug, payload")
    .eq("kind", "cosmetic");

  const slotItems = (allCosmetics ?? []).filter(
    (item) => parseShopItemPayload(item.payload).cosmeticSlot === parsed.data.slot,
  );
  const slotItemIds = slotItems.map((item) => item.id);

  if (parsed.data.slug !== null) {
    const target = slotItems.find((item) => item.slug === parsed.data.slug);
    if (!target) {
      return { ok: false, error: "Cosmetic item not found for this slot." };
    }

    const { data: owned } = await admin
      .from("user_inventory")
      .select("id, quantity")
      .eq("user_id", user.id)
      .eq("item_id", target.id)
      .gt("quantity", 0)
      .maybeSingle();

    if (!owned) {
      return { ok: false, error: "Unlock this cosmetic in the Shop first." };
    }

    if (slotItemIds.length > 0) {
      await admin
        .from("user_inventory")
        .update({ equipped: false })
        .eq("user_id", user.id)
        .in("item_id", slotItemIds);
    }

    await admin
      .from("user_inventory")
      .update({ equipped: true })
      .eq("id", owned.id)
      .eq("user_id", user.id);
  } else if (slotItemIds.length > 0) {
    await admin
      .from("user_inventory")
      .update({ equipped: false })
      .eq("user_id", user.id)
      .in("item_id", slotItemIds);
  }

  revalidatePath("/", "layout");
  revalidatePath("/shop");
  revalidatePath("/profile");
  return { ok: true, data: { slot: parsed.data.slot, slug: parsed.data.slug } };
}
