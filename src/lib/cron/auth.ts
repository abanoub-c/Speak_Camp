import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

/**
 * Verifies `Authorization: Bearer <CRON_SECRET>` using constant-time comparison.
 * Returns null if authorized, or an error NextResponse otherwise.
 */
export function verifyCronRequest(request: Request): NextResponse | null {
  const expectedSecret = process.env.CRON_SECRET?.trim();
  if (!expectedSecret) {
    return NextResponse.json(
      { ok: false, error: "CRON_SECRET is not configured on the server." },
      { status: 503 },
    );
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const prefix = "Bearer ";
  if (!authHeader.startsWith(prefix)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const provided = authHeader.slice(prefix.length).trim();
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expectedSecret, "utf8");

  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  return null;
}
