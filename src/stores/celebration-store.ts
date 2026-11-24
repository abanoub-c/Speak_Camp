"use client";

import { create } from "zustand";
import { getLevelProgressPercent, getLevelTitle, type GamificationRewardSummary } from "@/types/domain";

export interface LiveGamificationStats {
  pointsBalance: number;
  lifetimePoints: number;
  level: number;
  levelTitle: string;
  levelProgress: number;
  updatedAt: number;
}

interface CelebrationState {
  activeLevelUp: GamificationRewardSummary | null;
  lastRewardSummary: GamificationRewardSummary | null;
  liveStats: LiveGamificationStats | null;
  triggerReward: (reward: GamificationRewardSummary | null | undefined) => void;
  syncLiveStats: (stats: {
    pointsBalance: number;
    lifetimePoints: number;
    level: number;
  }) => void;
  dismissLevelUp: () => void;
}

export const useCelebrationStore = create<CelebrationState>((set) => ({
  activeLevelUp: null,
  lastRewardSummary: null,
  liveStats: null,
  triggerReward: (reward) => {
    if (!reward) return;
    set((state) => ({
      lastRewardSummary: reward,
      activeLevelUp: reward.leveledUp ? reward : state.activeLevelUp,
      liveStats: {
        pointsBalance: reward.newBalance,
        lifetimePoints: reward.newLifetimePoints,
        level: reward.newLevel,
        levelTitle: reward.newLevelTitle,
        levelProgress: getLevelProgressPercent(reward.newLifetimePoints, reward.newLevel),
        updatedAt: Date.now(),
      },
    }));
  },
  syncLiveStats: ({ pointsBalance, lifetimePoints, level }) =>
    set({
      liveStats: {
        pointsBalance,
        lifetimePoints,
        level,
        levelTitle: getLevelTitle(level),
        levelProgress: getLevelProgressPercent(lifetimePoints, level),
        updatedAt: Date.now(),
      },
    }),
  dismissLevelUp: () => set({ activeLevelUp: null }),
}));
