import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { SignupForm } from "@/features/auth/components/SignupForm";

export const metadata: Metadata = {
  title: "Create account",
};

export default function SignupPage() {
  return (
    <Card variant="hero" className="w-full max-w-[440px]">
      <div className="mb-6 space-y-1.5">
        <h1 className="font-display text-[26px] font-bold leading-tight text-text">
          Join SpeakCamp
        </h1>
        <p className="text-[14px] text-text-muted">
          Start your first speaking camp in under a minute.
        </p>
      </div>

      <SignupForm isConfigured={isSupabaseConfigured()} />
    </Card>
  );
}
