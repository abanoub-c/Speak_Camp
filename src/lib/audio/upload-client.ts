import { getAudioFileExtension } from "./recorder";
import type { PauseSegment, SessionExerciseType } from "@/types/domain";

export interface RecordingUploadMetadata {
  sessionId?: string | null;
  campId?: string | null;
  categoryId?: string | null;
  videoId?: string | null;
  aiClipId?: string | null;
  retestOfSessionId?: string | null;
  pattern?: number[] | null;
  exerciseType: SessionExerciseType;
  topic: string;
  roundIndex: number;
  targetSeconds?: number | null;
  durationSeconds: number;
  trimmedDurationSeconds?: number | null;
  pauses: PauseSegment[];
}

export interface RecordingUploadResult {
  sessionId: string;
  recordingId: string;
  audioPath?: string;
}

const DIRECT_FALLBACK_MAX_BYTES = 4 * 1024 * 1024; // 4 MB safety ceiling under Vercel's 4.5 MB limit

/**
 * Uploads a recorded audio blob using direct-to-Supabase Storage signed URLs
 * (supporting up to 25 MB cleanly on Vercel Hobby without hitting the 4.5 MB body cap),
 * with automatic fallback to `/api/recordings/upload` for small clips if needed.
 */
export async function uploadRecordingAudio(options: {
  blob: Blob;
  mimeType: string;
  filenamePrefix?: string;
  metadata: RecordingUploadMetadata;
}): Promise<RecordingUploadResult> {
  const { blob, mimeType, filenamePrefix = "recording", metadata } = options;

  // 1. Try direct-to-Supabase Storage signed upload flow
  try {
    const signRes = await fetch("/api/recordings/upload-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mimeType: mimeType || blob.type || "audio/webm",
        sizeBytes: blob.size,
        metadata,
      }),
    });

    if (signRes.ok) {
      const signed = (await signRes.json()) as {
        sessionId: string;
        recordingId: string;
        audioPath: string;
        signedUrl: string;
        mimeType: string;
      };

      const putRes = await fetch(signed.signedUrl, {
        method: "PUT",
        headers: {
          "Content-Type": signed.mimeType,
          "x-upsert": "true",
        },
        body: blob,
      });

      if (!putRes.ok) {
        throw new Error(`Direct storage upload failed (${putRes.status}).`);
      }

      const confirmRes = await fetch("/api/recordings/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: signed.sessionId,
          recordingId: signed.recordingId,
          audioPath: signed.audioPath,
          mimeType: signed.mimeType,
          metadata: {
            ...metadata,
            sessionId: signed.sessionId,
          },
        }),
      });

      const confirmJson = (await confirmRes.json()) as {
        sessionId?: string;
        recordingId?: string;
        audioPath?: string;
        error?: string;
      };

      if (!confirmRes.ok || !confirmJson.sessionId || !confirmJson.recordingId) {
        throw new Error(confirmJson.error ?? "Could not confirm uploaded recording.");
      }

      return {
        sessionId: confirmJson.sessionId,
        recordingId: confirmJson.recordingId,
        audioPath: confirmJson.audioPath,
      };
    }

    // If the server explicitly rejected auth/validation (400/401/403/404/413/415), propagate immediately
    if (signRes.status >= 400 && signRes.status < 500) {
      const errBody = (await signRes.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error ?? "Recording upload failed.");
    }
  } catch (err) {
    // Only fall back to proxied upload for files safely under Vercel's 4.5 MB body limit
    if (blob.size > DIRECT_FALLBACK_MAX_BYTES) {
      throw err instanceof Error ? err : new Error("Failed to upload recording.");
    }
  }

  // 2. Fallback: multipart proxy via /api/recordings/upload
  const ext = getAudioFileExtension(mimeType || blob.type || "audio/webm");
  const formData = new FormData();
  formData.append("audio", blob, `${filenamePrefix}.${ext}`);
  formData.append("metadata", JSON.stringify(metadata));

  const uploadRes = await fetch("/api/recordings/upload", {
    method: "POST",
    body: formData,
  });

  const uploadJson = (await uploadRes.json().catch(() => ({}))) as {
    sessionId?: string;
    recordingId?: string;
    audioPath?: string;
    error?: string;
  };

  if (!uploadRes.ok || !uploadJson.recordingId || !uploadJson.sessionId) {
    throw new Error(uploadJson.error ?? "Failed to upload recording.");
  }

  return {
    sessionId: uploadJson.sessionId,
    recordingId: uploadJson.recordingId,
    audioPath: uploadJson.audioPath,
  };
}
