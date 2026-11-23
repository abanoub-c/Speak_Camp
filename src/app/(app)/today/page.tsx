import type { Metadata } from "next";
import { PagePlaceholder } from "@/components/layout/PagePlaceholder";

export const metadata: Metadata = {
  title: "Today",
};

export default function TodayPage() {
  return (
    <PagePlaceholder
      title="Today"
      description="Your daily speaking practice hub — focused on action, with zero clutter."
      phase="Phase 3"
      highlights={[
        "Hero Streak card with total practice days inside",
        "Daily motivational quote right beside your streak",
        "Current camp circular progress ring",
        "Today's camp checklist & quick start practice CTAs",
      ]}
      actionHref="/design"
      actionLabel="Explore Design System"
    />
  );
}
