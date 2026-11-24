"use client";

import { create } from "zustand";
import type { PauseSegment } from "@/types/domain";

export type RecorderStatus =
  | "idle"
  | "requesting_mic"
  | "recording"
  | "paused"
  | "finalizing"
  | "stopped"
  | "error";

export type MicPermissionState = "unknown" | "granted" | "denied";

export interface CapturedRecording {
  blob: Blob;
  audioUrl: string;
  mimeType: string;
  durationSeconds: number;
  trimmedDurationSeconds: number;
  speakingTimeSeconds: number;
  pauses: PauseSegment[];
  pendingLocalId: string | null;
}

interface RecorderState {
  status: RecorderStatus;
  permission: MicPermissionState;
  elapsedMs: number;
  inputLevel: number;
  mimeType: string;
  captured: CapturedRecording | null;
  pendingCount: number;
  error: string | null;

  setStatus: (status: RecorderStatus) => void;
  setPermission: (permission: MicPermissionState) => void;
  setElapsedMs: (elapsedMs: number) => void;
  setInputLevel: (level: number) => void;
  setMimeType: (mimeType: string) => void;
  setCaptured: (captured: CapturedRecording | null) => void;
  setPendingCount: (count: number) => void;
  setError: (error: string | null) => void;
  reset: () => void;
}

const INITIAL_STATE = {
  status: "idle" as RecorderStatus,
  permission: "unknown" as MicPermissionState,
  elapsedMs: 0,
  inputLevel: 0,
  mimeType: "",
  captured: null as CapturedRecording | null,
  pendingCount: 0,
  error: null as string | null,
};

export const useRecorderStore = create<RecorderState>((set, get) => ({
  ...INITIAL_STATE,

  setStatus: (status) => set({ status }),
  setPermission: (permission) => set({ permission }),
  setElapsedMs: (elapsedMs) => set({ elapsedMs }),
  setInputLevel: (inputLevel) => set({ inputLevel }),
  setMimeType: (mimeType) => set({ mimeType }),

  setCaptured: (captured) => {
    const prev = get().captured;
    if (prev?.audioUrl && prev.audioUrl !== captured?.audioUrl) {
      URL.revokeObjectURL(prev.audioUrl);
    }
    set({ captured });
  },

  setPendingCount: (pendingCount) => set({ pendingCount }),
  setError: (error) => set({ error, status: error ? "error" : get().status }),

  reset: () => {
    const prev = get().captured;
    if (prev?.audioUrl) {
      URL.revokeObjectURL(prev.audioUrl);
    }
    set({
      ...INITIAL_STATE,
      permission: get().permission,
      pendingCount: get().pendingCount,
    });
  },
}));
