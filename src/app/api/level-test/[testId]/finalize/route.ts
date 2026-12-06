import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { finalizeLevelTest } from "@/features/level-test/pipeline";
import { levelTestFinalizeBodySchema, uuidSchema } from "@/features/level-test/schemas";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

interface RouteContext {
  params: Promise<{ testId: string }>;
}

/**
 * POST /api/level-test/[testId]/finalize
 * Aggregates all evaluated parts, runs deterministic CEFR + world benchmark scoring,
 * generates the coaching roadmap, awards points, and marks the test completed.
 */
export async function POST(request: Request, context: RouteContext) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }

  const { testId } = await context.params;
  if (!uuidSchema.safeParse(testId).success) {
    return NextResponse.json({ error: "Invalid test ID." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let bodyJson: unknown = {};
  try {
    const text = await request.text();
    if (text.trim()) bodyJson = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = levelTestFinalizeBodySchema.safeParse(bodyJson);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  try {
    const result = await finalizeLevelTest(supabase, {
      testId,
      userId: user.id,
      requestedMode: parsed.data.provider,
    });

    revalidatePath("/level-test");
    revalidatePath(`/level-test/${testId}`);
    revalidatePath("/profile");
    revalidatePath("/progress");
    revalidatePath("/learn");
    revalidatePath("/learn/patterns");

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not finalize Level Test." },
      { status: 500 },
    );
  }
}
