import { NextResponse } from "next/server";
import { evaluateLevelTestItem } from "@/features/level-test/pipeline";
import { levelTestEvaluateBodySchema, uuidSchema } from "@/features/level-test/schemas";
import { AiConfigError, AiQuotaError } from "@/lib/ai/models";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

interface RouteContext {
  params: Promise<{ testId: string; itemId: string }>;
}

/**
 * POST /api/level-test/[testId]/items/[itemId]/evaluate
 * Evaluates one recorded Level Test item in the background (or marks it skipped).
 */
export async function POST(request: Request, context: RouteContext) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }

  const { testId, itemId } = await context.params;
  if (!uuidSchema.safeParse(testId).success || !uuidSchema.safeParse(itemId).success) {
    return NextResponse.json({ error: "Invalid test or item ID." }, { status: 400 });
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

  const parsed = levelTestEvaluateBodySchema.safeParse(bodyJson);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid evaluation payload." }, { status: 400 });
  }

  if (parsed.data.skip) {
    const { error } = await supabase
      .from("level_test_items")
      .update({ status: "skipped", error_message: null })
      .eq("id", itemId)
      .eq("test_id", testId)
      .eq("user_id", user.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, itemId, status: "skipped" });
  }

  try {
    const result = await evaluateLevelTestItem(supabase, {
      testId,
      itemId,
      userId: user.id,
      requestedMode: parsed.data.provider,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof AiConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    if (err instanceof AiQuotaError) {
      return NextResponse.json({ error: err.message }, { status: 429 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Item evaluation failed." },
      { status: 500 },
    );
  }
}
