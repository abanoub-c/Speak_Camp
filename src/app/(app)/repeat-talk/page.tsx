import type { Metadata } from "next";
import { PagePlaceholder } from "@/components/layout/PagePlaceholder";

export const metadata: Metadata = {
  title: "Repeat Talk",
};

export default function RepeatTalkPage() {
  return (
    <PagePlaceholder
      title="Repeat Talk"
      description="Build fluency with Nation's 4/3/2 speaking rounds across custom categories."
      phase="Phase 5"
      highlights={[
        "4/3/2, 3/2/1, 4/3/2/1, 2/1.5/1, and custom patterns",
        "14 built-in categories plus custom categories & topics",
        "Full-focus countdown with waveform & live captions",
        "Per-round deltas, transcript highlights, and Retest mode",
      ]}
    />
  );
}
