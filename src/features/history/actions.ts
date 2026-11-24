"use server";

import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

const sessionIdSchema = z.string().uuid();

export interface SignedSessionAudioItem {
  recordingId: string;
  roundIndex: number;
  durationSeconds: number;
  signedUrl: string | null;
  transcript: string;
}

export async function getSessionSignedAudioAction(sessionId: string): Promise<
  | { ok: true; recordings: SignedSessionAudioItem[] }
  | { ok: false; error: string }
> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }

  const parsed = sessionIdSchema.safeParse(sessionId);
  if (!parsed.success) {
    return { ok: false, error: "Invalid session ID." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: "Unauthorized." };
  }

  const { data: rows, error } = await supabase
    .from("recordings")
    .select("id, round_index, duration_seconds, audio_path, transcript")
    .eq("session_id", parsed.data)
    .eq("user_id", user.id)
    .order("round_index", { ascending: true });

  if (error) {
    return { ok: false, error: error.message || "Could not load recordings." };
  }

  const recordings = await Promise.all(
    (rows ?? []).map(async (rec) => {
      let signedUrl: string | null = null;
      if (rec.audio_path) {
        const { data } = await supabase.storage
          .from("recordings")
          .createSignedUrl(rec.audio_path, 3600);
        signedUrl = data?.signedUrl ?? null;
      }
      return {
        recordingId: rec.id,
        roundIndex: rec.round_index,
        durationSeconds: Number(rec.duration_seconds) || 0,
        signedUrl,
        transcript: rec.transcript ?? "",
      };
    }),
  );

  return { ok: true, recordings };
}
