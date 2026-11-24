import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/database";
import { isSupabaseConfigured } from "./config";
import { ONBOARDED_COOKIE_NAME, ONBOARDED_COOKIE_OPTIONS } from "./onboarded-cookie";

const PUBLIC_AUTH_ROUTES = [
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/robots.txt",
  "/api/health",
];

const PUBLIC_PREFIXES = ["/auth/", "/api/cron/"];

function isPublicPath(pathname: string): boolean {
  if (PUBLIC_AUTH_ROUTES.includes(pathname)) return true;
  if (PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return true;
  if (process.env.NODE_ENV !== "production" && pathname.startsWith("/design")) return true;
  return false;
}

function isAuthEntryPath(pathname: string): boolean {
  return pathname === "/login" || pathname === "/signup";
}

function redirectWithCookies(
  request: NextRequest,
  destination: string,
  sourceResponse: NextResponse,
): NextResponse {
  const url = request.nextUrl.clone();
  const [pathname = "/today", query] = destination.split("?");
  url.pathname = pathname;
  url.search = query ? `?${query}` : "";
  const redirectResponse = NextResponse.redirect(url);
  sourceResponse.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie);
  });
  return redirectResponse;
}

export async function updateSession(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;

  if (!isSupabaseConfigured()) {
    if (isPublicPath(pathname)) {
      return NextResponse.next({ request });
    }
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
    }
    const nextParam =
      pathname !== "/" && pathname !== "/today"
        ? `?next=${encodeURIComponent(pathname + request.nextUrl.search)}`
        : "";
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = nextParam;
    return NextResponse.redirect(url);
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
          if (headers) {
            Object.entries(headers).forEach(([key, value]) => {
              response.headers.set(key, value);
            });
          }
        },
      },
    },
  );

  // Local JWT verification via cached JWKS (0 network round-trips for valid tokens).
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub ?? null;

  // Unauthenticated user requesting a protected route
  if (!userId) {
    if (request.cookies.has(ONBOARDED_COOKIE_NAME)) {
      response.cookies.delete(ONBOARDED_COOKIE_NAME);
    }
    if (isPublicPath(pathname)) {
      return response;
    }
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }
    const nextParam =
      pathname !== "/" && pathname !== "/today"
        ? `?next=${encodeURIComponent(pathname + request.nextUrl.search)}`
        : "";
    return redirectWithCookies(request, `/login${nextParam}`, response);
  }

  // Allow auth callback, password reset & dev design guide when signed in
  if (
    pathname.startsWith("/auth/") ||
    pathname === "/reset-password" ||
    (process.env.NODE_ENV !== "production" && pathname.startsWith("/design"))
  ) {
    return response;
  }

  // Fast path: skip DB lookup when we already confirmed onboarding for this user.
  const onboardedCookie = request.cookies.get(ONBOARDED_COOKIE_NAME)?.value;
  let onboarded = onboardedCookie === userId;

  if (!onboarded) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("onboarded")
      .eq("id", userId)
      .maybeSingle();

    onboarded = profile?.onboarded ?? false;

    if (onboarded) {
      response.cookies.set(ONBOARDED_COOKIE_NAME, userId, ONBOARDED_COOKIE_OPTIONS);
    }
  }

  if (!onboarded) {
    if (pathname !== "/onboarding") {
      return redirectWithCookies(request, "/onboarding", response);
    }
    return response;
  }

  // Onboarded user visiting auth entry routes or /onboarding → send to /today
  if (isAuthEntryPath(pathname) || pathname === "/onboarding") {
    return redirectWithCookies(request, "/today", response);
  }

  return response;
}
