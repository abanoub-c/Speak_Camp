import type { Metadata } from "next";
import { PagePlaceholder } from "@/components/layout/PagePlaceholder";

export const metadata: Metadata = {
  title: "History",
};

export default function HistoryPage() {
  return (
    <PagePlaceholder
      title="History"
      description="Every camp and speaking session saved forever, filterable and replayable."
      phase="Phase 11"
      highlights={[
        "Filter by camp, exercise type, date range, and category",
        "Audio playback & full transcript review for every recording",
        "Before/after camp completion comparisons",
        "Full JSON export for your personal archive",
      ]}
    />
  );
}
