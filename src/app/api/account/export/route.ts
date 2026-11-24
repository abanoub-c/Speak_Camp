import { NextResponse } from "next/server";
import { getLocalToday } from "@/lib/date/tz";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

async function safeQuery(
  promise: PromiseLike<{ data: unknown; error: unknown }>,
): Promise<unknown> {
  try {
    const res = await promise;
    if (res.error) return null;
    return res.data ?? null;
  } catch {
    return null;
  }
}

/**
 * GET /api/account/export
 * Returns a complete JSON archive of the signed-in user's SpeakCamp data
 * (PRD §3.1 & §4 privacy: full personal archive export).
 */
export async function GET() {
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

  const [
    profile,
    stats,
    camps,
    campExercises,
    campGoals,
    practiceSessions,
    recordings,
    metricResults,
    mistakes,
    mistakeOccurrences,
    drillAttempts,
    customCategories,
    customTopics,
    customVideos,
    aiClips,
    aiUsage,
    pointsLedger,
    inventory,
    notifications,
  ] = await Promise.all([
    safeQuery(supabase.from("profiles").select("*").eq("id", user.id).maybeSingle()),
    safeQuery(supabase.from("user_stats").select("*").eq("user_id", user.id).maybeSingle()),
    safeQuery(
      supabase
        .from("camps")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
    ),
    safeQuery(supabase.from("camp_exercises").select("*").eq("user_id", user.id)),
    safeQuery(supabase.from("camp_goals").select("*").eq("user_id", user.id)),
    safeQuery(
      supabase
        .from("practice_sessions")
        .select("*")
        .eq("user_id", user.id)
        .order("started_at", { ascending: false }),
    ),
    safeQuery(
      supabase
        .from("recordings")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
    ),
    safeQuery(
      supabase
        .from("metric_results")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
    ),
    safeQuery(
      supabase
        .from("mistakes")
        .select("*")
        .eq("user_id", user.id)
        .order("last_seen_at", { ascending: false }),
    ),
    safeQuery(
      supabase
        .from("mistake_occurrences")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
    ),
    safeQuery(
      supabase
        .from("drill_attempts")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
    ),
    safeQuery(supabase.from("categories").select("*").eq("user_id", user.id)),
    safeQuery(supabase.from("topics").select("*").eq("user_id", user.id)),
    safeQuery(supabase.from("videos").select("*").eq("user_id", user.id)),
    safeQuery(
      supabase
        .from("ai_clips")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
    ),
    safeQuery(supabase.from("ai_usage").select("*").eq("user_id", user.id)),
    safeQuery(
      supabase
        .from("points_ledger")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
    ),
    safeQuery(
      supabase
        .from("user_inventory")
        .select("*, shop_items(slug, name, kind)")
        .eq("user_id", user.id),
    ),
    safeQuery(
      supabase
        .from("notifications")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
    ),
  ]);

  const profileRecord =
    profile && typeof profile === "object" ? (profile as Record<string, unknown>) : null;
  const profileTimezone =
    typeof profileRecord?.timezone === "string" ? profileRecord.timezone : "UTC";
  const dateStamp = getLocalToday(profileTimezone);

  const exportPayload = {
    schemaVersion: 1,
    app: "SpeakCamp",
    exportedAt: new Date().toISOString(),
    account: {
      id: user.id,
      email: user.email ?? null,
    },
    profile,
    stats,
    camps: camps ?? [],
    campExercises: campExercises ?? [],
    campGoals: campGoals ?? [],
    practiceSessions: practiceSessions ?? [],
    recordings: recordings ?? [],
    metricResults: metricResults ?? [],
    mistakes: mistakes ?? [],
    mistakeOccurrences: mistakeOccurrences ?? [],
    drillAttempts: drillAttempts ?? [],
    customCategories: customCategories ?? [],
    customTopics: customTopics ?? [],
    customVideos: customVideos ?? [],
    aiClips: aiClips ?? [],
    aiUsage: aiUsage ?? [],
    pointsLedger: pointsLedger ?? [],
    inventory: inventory ?? [],
    notifications: notifications ?? [],
  };

  return new NextResponse(JSON.stringify(exportPayload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="speakcamp-export-${dateStamp}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
