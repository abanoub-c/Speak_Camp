import type { Metadata } from "next";
import { PagePlaceholder } from "@/components/layout/PagePlaceholder";

export const metadata: Metadata = {
  title: "Profile",
};

export default function ProfilePage() {
  return (
    <PagePlaceholder
      title="Profile & Settings"
      description="Manage your timezone, CEFR level, theme skin, filler list, and account."
      phase="Phase 1"
      highlights={[
        "Timezone-aware day & streak calculations",
        "Custom filler word list & long-pause threshold (700–3000 ms)",
        "Switch equipped themes and daily goal minutes",
        "Export data (JSON) or manage account settings",
      ]}
    />
  );
}
