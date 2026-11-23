import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/database";
import { isSupabaseConfigured } from "./config";

const PUBLIC_AUTH_ROUTES = [
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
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

  // When Supabase env vars are not yet configured, protect app routes by sending
  // users to /login (which displays a clear setup notice) while keeping auth & /design open.
  if (!isSupabaseConfigured()) {
    if (isPublicPath(pathname)) {
      return NextResponse.next({ request });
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
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Unauthenticated user requesting a protected route
  if (!user) {
    if (isPublicPath(pathname)) {
      return response;
    }
    const nextParam =
      pathname !== "/" && pathname !== "/today"
        ? `?next=${encodeURIComponent(pathname + request.nextUrl.search)}`
        : "";
    return redirectWithCookies(request, `/login${nextParam}`, response);
  }

  // Allow auth callback & password reset even when signed in (recovery session)
  if (
    pathname.startsWith("/auth/") ||
    pathname === "/reset-password" ||
    (process.env.NODE_ENV !== "production" && pathname.startsWith("/design"))
  ) {
    return response;
  }

  // Check onboarding status for authenticated users
  const { data: profile } = await supabase
    .from("profiles")
    .select("onboarded")
    .eq("id", user.id)
    .maybeSingle();

  const onboarded = profile?.onboarded ?? false;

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
