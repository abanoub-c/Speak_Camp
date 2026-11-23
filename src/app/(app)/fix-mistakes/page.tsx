import type { Metadata } from "next";
import { PagePlaceholder } from "@/components/layout/PagePlaceholder";

export const metadata: Metadata = {
  title: "Fix Mistakes",
};

export default function FixMistakesPage() {
  return (
    <PagePlaceholder
      title="Fix Your Mistakes"
      description="Target your recurring grammar, pronunciation, filler, and structure habits."
      phase="Phase 9"
      highlights={[
        "Mistakes automatically grouped and ranked by frequency × recency",
        "Targeted spoken drills with your own past sentences",
        "Clear explanations and 3 correct examples per rule",
        "Mastery tracking (open → practicing → mastered) with bonus points",
      ]}
    />
  );
}
