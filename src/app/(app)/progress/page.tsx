import type { Metadata } from "next";
import { PagePlaceholder } from "@/components/layout/PagePlaceholder";

export const metadata: Metadata = {
  title: "Progress",
};

export default function ProgressPage() {
  return (
    <PagePlaceholder
      title="Progress"
      description="Interactive charts, single-number KPIs, and current camp progress."
      phase="Phase 7"
      highlights={[
        "KPI row: Camps completed (single number), minutes, sessions, level",
        "Current camp ring + horizontal progress line",
        "Interactive MetricChart grid (max 3 charts per row)",
        "Goals panel with on-track / behind / achieved status",
      ]}
    />
  );
}
