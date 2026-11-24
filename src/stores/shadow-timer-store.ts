"use client";

import { create } from "zustand";

export interface ShadowTimerState {
  sourceKey: string | null;
  sessionId: string | null;
  elapsedSeconds: number;
  lastSavedSeconds: number;
  reps: number;
  isRunning: boolean;
  autoStartWithPlayback: boolean;
  saving: boolean;
  lastSavedAt: string | null;

  initSource: (sourceKey: string) => void;
  start: () => void;
  pause: () => void;
  toggle: () => void;
  reset: () => void;
  tick: () => void;
  incrementReps: () => void;
  setAutoStartWithPlayback: (enabled: boolean) => void;
  setSessionId: (sessionId: string | null) => void;
  setSaving: (saving: boolean) => void;
  markSaved: (sessionId: string, savedSeconds: number) => void;
}

export const useShadowTimerStore = create<ShadowTimerState>((set) => ({
  sourceKey: null,
  sessionId: null,
  elapsedSeconds: 0,
  lastSavedSeconds: 0,
  reps: 0,
  isRunning: false,
  autoStartWithPlayback: true,
  saving: false,
  lastSavedAt: null,

  initSource: (sourceKey) =>
    set((state) => {
      if (state.sourceKey === sourceKey) {
        return state;
      }
      return {
        sourceKey,
        sessionId: null,
        elapsedSeconds: 0,
        lastSavedSeconds: 0,
        reps: 0,
        isRunning: false,
        saving: false,
        lastSavedAt: null,
      };
    }),

  start: () => set({ isRunning: true }),
  pause: () => set({ isRunning: false }),
  toggle: () => set((state) => ({ isRunning: !state.isRunning })),
  reset: () =>
    set({
      sessionId: null,
      elapsedSeconds: 0,
      lastSavedSeconds: 0,
      reps: 0,
      isRunning: false,
      saving: false,
      lastSavedAt: null,
    }),

  tick: () =>
    set((state) =>
      state.isRunning ? { elapsedSeconds: state.elapsedSeconds + 1 } : state,
    ),

  incrementReps: () => set((state) => ({ reps: state.reps + 1 })),

  setAutoStartWithPlayback: (enabled) => set({ autoStartWithPlayback: enabled }),

  setSessionId: (sessionId) => set({ sessionId }),

  setSaving: (saving) => set({ saving }),

  markSaved: (sessionId, savedSeconds) =>
    set({
      sessionId,
      lastSavedSeconds: savedSeconds,
      saving: false,
      lastSavedAt: new Date().toISOString(),
    }),
}));
