import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { persistShadowingProgress } from "@/features/shadowing/actions";
import { autosaveShadowingSchema } from "@/features/shadowing/schemas";
import { isSupabaseConfigured } from "@/lib/supabase/config";

/**
 * POST /api/shadowing/autosave
 * Supports `navigator.sendBeacon` and fetch-based 15-second shadowing timer autosave
 * so active shadowing time is preserved even if the user closes or navigates away.
 */
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }

  let bodyJson: unknown;
  try {
    const raw = await request.text();
    bodyJson = raw ? JSON.parse(raw) : {};
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = autosaveShadowingSchema.safeParse(bodyJson);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid shadowing autosave payload." },
      { status: 400 },
    );
  }

  const res = await persistShadowingProgress({
    ...parsed.data,
    markDone: parsed.data.durationSeconds >= 10,
    isAutosaveTick: true,
  });

  if (!res.success || !res.data) {
    const status = res.error === "Unauthorized." ? 401 : 500;
    return NextResponse.json({ error: res.error ?? "Autosave failed." }, { status });
  }

  revalidatePath("/", "layout");

  return NextResponse.json({
    sessionId: res.data.sessionId,
    durationSeconds: res.data.durationSeconds,
    gamification: res.data.gamification ?? null,
  });
}
