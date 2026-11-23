import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { ResetPasswordForm } from "@/features/auth/components/ResetPasswordForm";

export const metadata: Metadata = {
  title: "Choose a new password",
};

export default function ResetPasswordPage() {
  return (
    <Card className="w-full max-w-[440px]">
      <div className="mb-6 space-y-1.5">
        <h1 className="font-display text-[26px] font-bold leading-tight text-text">
          Choose a new password
        </h1>
        <p className="text-[14px] text-text-muted">
          Pick a strong password with at least 8 characters.
        </p>
      </div>

      <ResetPasswordForm isConfigured={isSupabaseConfigured()} />
    </Card>
  );
}
