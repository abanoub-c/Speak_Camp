import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { LoginForm } from "@/features/auth/components/LoginForm";
import { sanitizeNextPath } from "@/features/auth/schemas";

export const metadata: Metadata = {
  title: "Sign in",
};

const ERROR_MESSAGES: Record<string, string> = {
  auth_callback_failed: "Authentication failed or was cancelled. Please try signing in again.",
  verification_failed: "That verification link has expired or is invalid. Please request a new one.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; deleted?: string }>;
}) {
  const params = await searchParams;
  const next = sanitizeNextPath(params.next, "/today");
  const initialError = params.error ? ERROR_MESSAGES[params.error] : undefined;
  const accountDeleted = params.deleted === "1";

  return (
    <Card variant="hero" className="w-full max-w-[440px]">
      <div className="mb-6 space-y-1.5">
        <h1 className="font-display text-[26px] font-bold leading-tight text-text">
          Welcome back
        </h1>
        <p className="text-[14px] text-text-muted">
          Sign in to continue your daily speaking camp.
        </p>
      </div>

      {accountDeleted && (
        <div
          role="status"
          className="mb-5 rounded-[var(--radius-md)] border border-accent/40 bg-accent-soft px-3.5 py-2.5 text-[13px] text-accent"
        >
          Your account and speaking data have been permanently deleted.
        </div>
      )}

      <LoginForm
        next={next}
        initialError={initialError}
        isConfigured={isSupabaseConfigured()}
      />
    </Card>
  );
}
