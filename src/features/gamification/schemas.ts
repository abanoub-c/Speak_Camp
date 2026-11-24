import { z } from "zod";
import { ALL_THEMES } from "@/types/domain";

export const purchaseShopItemSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2, "Invalid item slug")
    .max(64, "Invalid item slug")
    .regex(/^[a-z0-9-]+$/, "Invalid item slug"),
});

export const equipThemeSchema = z.object({
  themeKey: z.enum(ALL_THEMES),
});

export const equipCosmeticSchema = z.object({
  slot: z.enum(["avatar_frame", "profile_badge", "celebration"]),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]+$/, "Invalid cosmetic slug")
    .nullable(),
});
