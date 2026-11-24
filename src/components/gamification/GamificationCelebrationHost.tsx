"use client";

import * as React from "react";
import { toast } from "sonner";
import { useCelebrationStore } from "@/stores/celebration-store";
import type { CelebrationStyle } from "@/types/domain";
import { LevelUpModal } from "./LevelUpModal";

export interface GamificationCelebrationHostProps {
  celebrationStyle?: CelebrationStyle | null;
}

/**
 * Mounted once inside `AppShell`. Displays concise point-earned / streak-milestone toasts
 * and opens `<LevelUpModal>` whenever any speaking session or camp completion triggers a level-up.
 */
export function GamificationCelebrationHost({
  celebrationStyle = null,
}: GamificationCelebrationHostProps) {
  const activeLevelUp = useCelebrationStore((s) => s.activeLevelUp);
  const lastRewardSummary = useCelebrationStore((s) => s.lastRewardSummary);
  const dismissLevelUp = useCelebrationStore((s) => s.dismissLevelUp);
  const announcedRef = React.useRef<unknown>(null);

  React.useEffect(() => {
    if (!lastRewardSummary || announcedRef.current === lastRewardSummary) return;
    announcedRef.current = lastRewardSummary;

    if (lastRewardSummary.streak.milestoneReached) {
      toast.success(
        `${lastRewardSummary.streak.milestoneReached}-day streak milestone reached! 🔥`,
        {
          description: `You now have ${lastRewardSummary.streak.totalPracticeDays} total practice days.`,
        },
      );
    } else if (lastRewardSummary.streak.freezesConsumed > 0) {
      toast.info(
        `Streak Freeze protected your ${lastRewardSummary.streak.currentStreak}-day streak! 🛡️`,
      );
    }

    if (lastRewardSummary.totalPointsAwarded > 0 && !lastRewardSummary.leveledUp) {
      const topReasons = lastRewardSummary.breakdown
        .slice(0, 3)
        .map((b) => `${b.label} (+${b.amount})`)
        .join(" · ");
      toast.success(`+${lastRewardSummary.totalPointsAwarded} pts earned!`, {
        description: topReasons || undefined,
      });
    }
  }, [lastRewardSummary]);

  return (
    <LevelUpModal
      open={Boolean(activeLevelUp)}
      reward={activeLevelUp}
      celebrationStyle={celebrationStyle}
      onClose={dismissLevelUp}
    />
  );
}
