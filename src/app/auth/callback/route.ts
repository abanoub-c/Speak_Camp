import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { ONBOARDED_COOKIE_NAME, ONBOARDED_COOKIE_OPTIONS } from "@/lib/supabase/onboarded-cookie";
import { sanitizeNextPath } from "@/features/auth/schemas";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = sanitizeNextPath(searchParams.get("next"), "/today");

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(`${origin}/login?error=supabase_not_configured`);
  }

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error && data.user) {
      if (next === "/reset-password") {
        return NextResponse.redirect(`${origin}/reset-password`);
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("onboarded")
        .eq("id", data.user.id)
        .maybeSingle();

      const isOnboarded = Boolean(profile?.onboarded);
      const destination = isOnboarded ? next : "/onboarding";
      const response = NextResponse.redirect(`${origin}${destination}`);

      if (isOnboarded) {
        response.cookies.set(ONBOARDED_COOKIE_NAME, data.user.id, ONBOARDED_COOKIE_OPTIONS);
      }

      return response;
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}
