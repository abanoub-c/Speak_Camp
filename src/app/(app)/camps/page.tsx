import type { Metadata } from "next";
import { PagePlaceholder } from "@/components/layout/PagePlaceholder";

export const metadata: Metadata = {
  title: "Camps",
};

export default function CampsPage() {
  return (
    <PagePlaceholder
      title="Camps"
      description="Create unlimited time-boxed speaking camps tailored to your goals."
      phase="Phase 2"
      highlights={[
        "5-step Camp creation wizard with live summary",
        "Active, Scheduled, Completed, and All tabs",
        "Per-exercise Shadowing & Repeat Talk settings",
        "Day-by-day grid, progress ring, and per-camp goals",
      ]}
    />
  );
}
