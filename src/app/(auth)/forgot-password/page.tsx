import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { ForgotPasswordForm } from "@/features/auth/components/ForgotPasswordForm";

export const metadata: Metadata = {
  title: "Reset password",
};

export default function ForgotPasswordPage() {
  return (
    <Card className="w-full max-w-[440px]">
      <div className="mb-6 space-y-1.5">
        <h1 className="font-display text-[26px] font-bold leading-tight text-text">
          Reset your password
        </h1>
        <p className="text-[14px] text-text-muted">
          Enter your email and we&apos;ll send you a secure reset link.
        </p>
      </div>

      <ForgotPasswordForm isConfigured={isSupabaseConfigured()} />
    </Card>
  );
}
