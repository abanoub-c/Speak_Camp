import type { Metadata } from "next";
import { PagePlaceholder } from "@/components/layout/PagePlaceholder";

export const metadata: Metadata = {
  title: "Shop",
};

export default function ShopPage() {
  return (
    <PagePlaceholder
      title="Shop"
      description="Spend your earned points on app skins, power-ups, AI credits, and cosmetics."
      phase="Phase 8"
      highlights={[
        "Unlockable themes: Forest, Ocean, Sakura, Neon Night, Desert Sun",
        "Power-ups: Streak Freeze and Double Points (24h)",
        "AI voice credits & Deep Feedback Reports",
        "Live theme previews and inventory management",
      ]}
    />
  );
}
