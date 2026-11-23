import type { Metadata } from "next";
import { PagePlaceholder } from "@/components/layout/PagePlaceholder";

export const metadata: Metadata = {
  title: "Shadowing",
};

export default function ShadowingPage() {
  return (
    <PagePlaceholder
      title="Shadowing"
      description="Shadow curated A1–C2 videos or generate AI 1-minute voices on any topic."
      phase="Phase 6"
      highlights={[
        "CEFR tabs (A1–C2) with category filters",
        "Embedded YouTube IFrame player with speed & A-B loop",
        "Sticky shadowing timer with 15-second autosave",
        "AI 1-minute voice generator with transcript sync",
      ]}
    />
  );
}
