"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAppUrl, isSupabaseConfigured } from "@/lib/supabase/config";
import { ONBOARDED_COOKIE_NAME, ONBOARDED_COOKIE_OPTIONS } from "@/lib/supabase/onboarded-cookie";
import { createClient } from "@/lib/supabase/server";
import {
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  sanitizeNextPath,
  signupSchema,
  type ForgotPasswordInput,
  type LoginInput,
  type ResetPasswordInput,
  type SignupInput,
} from "./schemas";

export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string };

const NOT_CONFIGURED_MSG =
  "Supabase is not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local.";

export async function signInWithPassword(
  rawInput: LoginInput,
): Promise<ActionResult<{ redirectTo: string }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: NOT_CONFIGURED_MSG };
  }

  const parsed = loginSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid credentials." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error || !data.user) {
    return {
      ok: false,
      error: error?.message || "Could not sign in. Check your email and password.",
    };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("onboarded")
    .eq("id", data.user.id)
    .maybeSingle();

  const isOnboarded = Boolean(profile?.onboarded);
  if (isOnboarded) {
    const cookieStore = await cookies();
    cookieStore.set(ONBOARDED_COOKIE_NAME, data.user.id, ONBOARDED_COOKIE_OPTIONS);
  }

  const redirectTo = isOnboarded
    ? sanitizeNextPath(parsed.data.next, "/today")
    : "/onboarding";

  revalidatePath("/", "layout");
  return { ok: true, data: { redirectTo } };
}

export async function signUpWithPassword(
  rawInput: SignupInput,
): Promise<ActionResult<{ needsEmailConfirmation: boolean; redirectTo: string }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: NOT_CONFIGURED_MSG };
  }

  const parsed = signupSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check your details." };
  }

  const supabase = await createClient();
  const appUrl = getAppUrl();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${appUrl}/auth/callback?next=/onboarding`,
      data: parsed.data.displayName ? { full_name: parsed.data.displayName } : undefined,
    },
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  const needsEmailConfirmation = !data.session;
  revalidatePath("/", "layout");

  return {
    ok: true,
    data: {
      needsEmailConfirmation,
      redirectTo: "/onboarding",
    },
  };
}

export async function requestPasswordReset(
  rawInput: ForgotPasswordInput,
): Promise<ActionResult<{ message: string }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: NOT_CONFIGURED_MSG };
  }

  const parsed = forgotPasswordSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Enter a valid email." };
  }

  const supabase = await createClient();
  const appUrl = getAppUrl();

  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${appUrl}/auth/callback?next=/reset-password`,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  return {
    ok: true,
    data: {
      message: "If an account exists for that email, we sent a password reset link.",
    },
  };
}

export async function updatePassword(
  rawInput: ResetPasswordInput,
): Promise<ActionResult<{ redirectTo: string }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: NOT_CONFIGURED_MSG };
  }

  const parsed = resetPasswordSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid password." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/", "layout");
  return { ok: true, data: { redirectTo: "/today" } };
}

export async function signOut(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  const cookieStore = await cookies();
  cookieStore.delete(ONBOARDED_COOKIE_NAME);
  revalidatePath("/", "layout");
  redirect("/login");
}
