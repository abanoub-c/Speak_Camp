import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

/**
 * GET /api/health
 * Lightweight healthcheck endpoint for Vercel monitoring and Coolify container probes.
 */
export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      service: "speakcamp",
      supabaseConfigured: isSupabaseConfigured(),
      timestamp: new Date().toISOString(),
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
