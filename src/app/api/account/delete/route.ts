import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { ONBOARDED_COOKIE_NAME } from "@/lib/supabase/onboarded-cookie";
import { createClient } from "@/lib/supabase/server";

const deleteAccountSchema = z.object({
  confirmation: z.literal("DELETE"),
});

/**
 * POST /api/account/delete
 * Permanently deletes the signed-in user's private audio files, all database rows
 * (via `on delete cascade` from `auth.users`), and their authentication account.
 */
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let bodyJson: unknown;
  try {
    bodyJson = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = deleteAccountSchema.safeParse(bodyJson);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Please type "DELETE" to confirm permanent account deletion.' },
      { status: 400 },
    );
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      {
        error:
          "Server admin credentials (SUPABASE_SERVICE_ROLE_KEY) are required to delete an account.",
      },
      { status: 503 },
    );
  }

  // 1. Collect and remove private Storage audio files so no orphaned blobs remain.
  const [{ data: recRows }, { data: clipRows }, { data: drillRows }] = await Promise.all([
    admin.from("recordings").select("audio_path").eq("user_id", user.id),
    admin.from("ai_clips").select("audio_path").eq("user_id", user.id),
    admin.from("drill_attempts").select("audio_path").eq("user_id", user.id),
  ]);

  const recordingPaths = Array.from(
    new Set(
      [
        ...(recRows ?? []).map((r) => r.audio_path),
        ...(drillRows ?? []).map((r) => r.audio_path),
      ].filter((p): p is string => typeof p === "string" && p.length > 0),
    ),
  );

  const aiAudioPaths = Array.from(
    new Set(
      (clipRows ?? [])
        .map((c) => c.audio_path)
        .filter((p): p is string => typeof p === "string" && p.length > 0),
    ),
  );

  // Supabase Storage remove() accepts batches; chunk at 100 for large archives.
  for (let i = 0; i < recordingPaths.length; i += 100) {
    const chunk = recordingPaths.slice(i, i + 100);
    await admin.storage.from("recordings").remove(chunk).catch(() => undefined);
  }

  for (let i = 0; i < aiAudioPaths.length; i += 100) {
    const chunk = aiAudioPaths.slice(i, i + 100);
    await admin.storage.from("ai-audio").remove(chunk).catch(() => undefined);
  }

  // 2. Delete the auth user (cascades profiles, user_stats, camps, sessions, recordings, etc.).
  const { error: deleteErr } = await admin.auth.admin.deleteUser(user.id);
  if (deleteErr) {
    return NextResponse.json(
      { error: deleteErr.message || "Could not delete account." },
      { status: 500 },
    );
  }

  // 3. Sign out local session cookies cleanly.
  await supabase.auth.signOut().catch(() => undefined);
  const cookieStore = await cookies();
  cookieStore.delete(ONBOARDED_COOKIE_NAME);

  return NextResponse.json({ ok: true });
}
