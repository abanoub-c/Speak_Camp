import type { PauseSegment, SessionExerciseType } from "@/types/domain";

const DB_NAME = "speakcamp-recordings";
const DB_VERSION = 1;
const STORE_NAME = "pending_uploads";

export interface PendingRecordingItem {
  id: string;
  sessionId?: string;
  campId?: string;
  exerciseType: SessionExerciseType;
  topic: string;
  roundIndex: number;
  targetSeconds?: number;
  blob: Blob;
  mimeType: string;
  durationSeconds: number;
  trimmedDurationSeconds: number;
  pauses: PauseSegment[];
  createdAt: string;
  retryCount: number;
  lastError?: string;
}

export interface PendingQueueStorage {
  put(item: PendingRecordingItem): Promise<void>;
  get(id: string): Promise<PendingRecordingItem | undefined>;
  getAll(): Promise<PendingRecordingItem[]>;
  delete(id: string): Promise<void>;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available in this environment."));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt", { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open IndexedDB."));
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode);
      const store = tx.objectStore(STORE_NAME);
      const request = executor(store);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed."));
    });
  } finally {
    db.close();
  }
}

export const indexedDbStorage: PendingQueueStorage = {
  async put(item) {
    await withStore("readwrite", (store) => store.put(item));
  },
  async get(id) {
    return withStore<PendingRecordingItem | undefined>("readonly", (store) => store.get(id));
  },
  async getAll() {
    const items = await withStore<PendingRecordingItem[]>("readonly", (store) => store.getAll());
    return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },
  async delete(id) {
    await withStore("readwrite", (store) => store.delete(id));
  },
};

/**
 * In-memory fallback adapter used when IndexedDB is unavailable (private mode / tests).
 */
export function createMemoryQueueStorage(): PendingQueueStorage {
  const map = new Map<string, PendingRecordingItem>();
  return {
    async put(item) {
      map.set(item.id, item);
    },
    async get(id) {
      return map.get(id);
    },
    async getAll() {
      return Array.from(map.values()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },
    async delete(id) {
      map.delete(id);
    },
  };
}

function resolveStorage(custom?: PendingQueueStorage): PendingQueueStorage {
  return custom ?? indexedDbStorage;
}

export async function savePendingRecording(
  input: Omit<PendingRecordingItem, "id" | "createdAt" | "retryCount"> & {
    id?: string;
    createdAt?: string;
    retryCount?: number;
  },
  storage?: PendingQueueStorage,
): Promise<PendingRecordingItem> {
  const item: PendingRecordingItem = {
    ...input,
    id:
      input.id ??
      (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `rec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`),
    createdAt: input.createdAt ?? new Date().toISOString(),
    retryCount: input.retryCount ?? 0,
  };

  try {
    await resolveStorage(storage).put(item);
  } catch {
    // Gracefully allow recording flow to proceed even if IndexedDB is blocked in private mode.
  }
  return item;
}

export async function getPendingRecording(
  id: string,
  storage?: PendingQueueStorage,
): Promise<PendingRecordingItem | undefined> {
  try {
    return await resolveStorage(storage).get(id);
  } catch {
    return undefined;
  }
}

export async function listPendingRecordings(
  storage?: PendingQueueStorage,
): Promise<PendingRecordingItem[]> {
  try {
    return await resolveStorage(storage).getAll();
  } catch {
    return [];
  }
}

export async function deletePendingRecording(
  id: string,
  storage?: PendingQueueStorage,
): Promise<void> {
  try {
    await resolveStorage(storage).delete(id);
  } catch {
    // Ignore deletion errors when storage is unavailable.
  }
}

export async function markPendingRecordingFailed(
  id: string,
  errorMessage: string,
  storage?: PendingQueueStorage,
): Promise<PendingRecordingItem | undefined> {
  const store = resolveStorage(storage);
  try {
    const existing = await store.get(id);
    if (!existing) return undefined;
    const updated: PendingRecordingItem = {
      ...existing,
      retryCount: existing.retryCount + 1,
      lastError: errorMessage,
    };
    await store.put(updated);
    return updated;
  } catch {
    return undefined;
  }
}

export interface FlushQueueResult {
  uploadedIds: string[];
  failedIds: string[];
}

/**
 * Attempts to upload all pending offline recordings in chronological order.
 * Deletes each item immediately after a successful upload; records retryCount & error on failure.
 */
export async function flushPendingRecordings(
  uploader: (item: PendingRecordingItem) => Promise<void>,
  storage?: PendingQueueStorage,
): Promise<FlushQueueResult> {
  const items = await listPendingRecordings(storage);
  const uploadedIds: string[] = [];
  const failedIds: string[] = [];

  for (const item of items) {
    try {
      await uploader(item);
      await deletePendingRecording(item.id, storage);
      uploadedIds.push(item.id);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Upload failed";
      await markPendingRecordingFailed(item.id, message, storage);
      failedIds.push(item.id);
    }
  }

  return { uploadedIds, failedIds };
}
