import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { runEvaluationPipeline } from "@/features/evaluation/pipeline";
import { analyzeRequestSchema, recordingIdSchema } from "@/features/evaluation/schemas";
import { AiConfigError, AiQuotaError } from "@/lib/ai/models";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const HOURLY_ANALYSIS_LIMIT = 40;

interface RouteContext {
  params: Promise<{ recordingId: string }>;
}

/**
 * GET /api/analyze/[recordingId]
 * Returns current staged status (`uploaded | transcribing | analyzing | done | failed`)
 * for real-time progress polling.
 */
export async function GET(_request: Request, context: RouteContext) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }

  const { recordingId } = await context.params;
  const parsedId = recordingIdSchema.safeParse(recordingId);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Invalid recording ID." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { data: recording, error } = await supabase
    .from("recordings")
    .select("id, session_id, status, error_message, updated_at")
    .eq("id", parsedId.data)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error || !recording) {
    return NextResponse.json({ error: "Recording not found." }, { status: 404 });
  }

  return NextResponse.json({
    recordingId: recording.id,
    sessionId: recording.session_id,
    status: recording.status,
    errorMessage: recording.error_message,
    updatedAt: recording.updated_at,
  });
}

/**
 * POST /api/analyze/[recordingId]
 * Runs the staged STT -> CAF Analysis -> Metrics evaluation pipeline.
 * Accepts optional `{ provider: "auto" | "gemini" | "groq" }` to switch LLMs on demand.
 */
export async function POST(request: Request, context: RouteContext) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }

  const { recordingId } = await context.params;
  const parsedId = recordingIdSchema.safeParse(recordingId);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Invalid recording ID." }, { status: 400 });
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
    if (text.trim()) {
      bodyJson = JSON.parse(text);
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsedBody = analyzeRequestSchema.safeParse(bodyJson);
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: parsedBody.error.issues[0]?.message ?? "Invalid provider option." },
      { status: 400 },
    );
  }

  // Simple per-user DB rate limit (Architecture §7).
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count: recentCount } = await supabase
    .from("recordings")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .gte("updated_at", oneHourAgo)
    .in("status", ["transcribing", "analyzing", "done"]);

  if (typeof recentCount === "number" && recentCount >= HOURLY_ANALYSIS_LIMIT) {
    return NextResponse.json(
      { error: "Hourly evaluation limit reached. Please wait a little while before analyzing more recordings." },
      { status: 429 },
    );
  }

  try {
    const result = await runEvaluationPipeline(
      supabase,
      parsedId.data,
      user.id,
      parsedBody.data.provider,
    );

    revalidatePath(`/sessions/${result.sessionId}`);
    revalidatePath("/today");
    revalidatePath("/progress");
    revalidatePath("/learn");
    revalidatePath("/learn/patterns");
    revalidatePath("/history");

    return NextResponse.json({
      recordingId: result.recordingId,
      sessionId: result.sessionId,
      status: "done",
      transcript: result.transcript,
      metrics: result.metrics,
      shadowing: result.analysis.shadowing ?? null,
      meta: result.analysis.meta,
      gamification: result.gamification ?? null,
    });
  } catch (err) {
    if (err instanceof AiConfigError) {
      return NextResponse.json({ error: err.message, code: "AI_CONFIG_MISSING" }, { status: 503 });
    }
    if (err instanceof AiQuotaError) {
      return NextResponse.json(
        {
          error: `${err.provider.toUpperCase()} quota or rate limit reached. Switch providers (Gemini ↔ Groq) and retry.`,
          code: "AI_QUOTA_EXCEEDED",
          provider: err.provider,
        },
        { status: 429 },
      );
    }

    const message = err instanceof Error ? err.message : "Evaluation failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
