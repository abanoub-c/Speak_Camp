"use client";

import { create } from "zustand";

interface NotificationsStoreState {
  unreadCount: number | null;
  setUnreadCount: (count: number) => void;
  decrementUnread: (by?: number) => void;
  incrementUnread: (by?: number) => void;
}

export const useNotificationsStore = create<NotificationsStoreState>((set) => ({
  unreadCount: null,
  setUnreadCount: (count) => set({ unreadCount: Math.max(0, Math.floor(count)) }),
  decrementUnread: (by = 1) =>
    set((state) => ({
      unreadCount: Math.max(0, (state.unreadCount ?? 0) - by),
    })),
  incrementUnread: (by = 1) =>
    set((state) => ({
      unreadCount: Math.max(0, (state.unreadCount ?? 0) + by),
    })),
}));
