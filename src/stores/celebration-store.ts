"use client";

import { create } from "zustand";
import type { GamificationRewardSummary } from "@/types/domain";

interface CelebrationState {
  activeLevelUp: GamificationRewardSummary | null;
  lastRewardSummary: GamificationRewardSummary | null;
  triggerReward: (reward: GamificationRewardSummary | null | undefined) => void;
  dismissLevelUp: () => void;
}

export const useCelebrationStore = create<CelebrationState>((set) => ({
  activeLevelUp: null,
  lastRewardSummary: null,
  triggerReward: (reward) => {
    if (!reward) return;
    set((state) => ({
      lastRewardSummary: reward,
      activeLevelUp: reward.leveledUp ? reward : state.activeLevelUp,
    }));
  },
  dismissLevelUp: () => set({ activeLevelUp: null }),
}));
