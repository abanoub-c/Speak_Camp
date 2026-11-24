import { describe, expect, it } from "vitest";
import {
  createMemoryQueueStorage,
  deletePendingRecording,
  flushPendingRecordings,
  getPendingRecording,
  listPendingRecordings,
  savePendingRecording,
} from "./idb-queue";

describe("lib/audio/idb-queue", () => {
  it("saves, lists, retrieves, and deletes pending recordings", async () => {
    const storage = createMemoryQueueStorage();
    const blob = new Blob(["audio-bytes"], { type: "audio/webm" });

    const saved = await savePendingRecording(
      {
        exerciseType: "free_talk",
        topic: "My morning routine",
        roundIndex: 0,
        blob,
        mimeType: "audio/webm",
        durationSeconds: 60,
        trimmedDurationSeconds: 58,
        pauses: [{ start: 12.1, end: 13.4 }],
      },
      storage,
    );

    expect(saved.id).toBeTruthy();
    expect(saved.retryCount).toBe(0);

    const fetched = await getPendingRecording(saved.id, storage);
    expect(fetched?.topic).toBe("My morning routine");
    expect(fetched?.pauses).toEqual([{ start: 12.1, end: 13.4 }]);

    const all = await listPendingRecordings(storage);
    expect(all).toHaveLength(1);

    await deletePendingRecording(saved.id, storage);
    expect(await listPendingRecordings(storage)).toHaveLength(0);
  });

  it("flushes pending recordings, deleting succeeded items and tracking retries on failures", async () => {
    const storage = createMemoryQueueStorage();
    const blob = new Blob(["audio-bytes"], { type: "audio/webm" });

    const first = await savePendingRecording(
      {
        id: "rec-1",
        createdAt: "2026-11-24T10:00:00.000Z",
        exerciseType: "free_talk",
        topic: "First clip",
        roundIndex: 0,
        blob,
        mimeType: "audio/webm",
        durationSeconds: 30,
        trimmedDurationSeconds: 29,
        pauses: [],
      },
      storage,
    );

    const second = await savePendingRecording(
      {
        id: "rec-2",
        createdAt: "2026-11-24T10:05:00.000Z",
        exerciseType: "free_talk",
        topic: "Second clip",
        roundIndex: 0,
        blob,
        mimeType: "audio/webm",
        durationSeconds: 45,
        trimmedDurationSeconds: 43,
        pauses: [],
      },
      storage,
    );

    const result = await flushPendingRecordings(async (item) => {
      if (item.id === second.id) {
        throw new Error("Network offline");
      }
    }, storage);

    expect(result.uploadedIds).toEqual([first.id]);
    expect(result.failedIds).toEqual([second.id]);

    const remaining = await listPendingRecordings(storage);
    expect(remaining).toHaveLength(1);
    expect(remaining[0]!.id).toBe(second.id);
    expect(remaining[0]!.retryCount).toBe(1);
    expect(remaining[0]!.lastError).toBe("Network offline");
  });
});
