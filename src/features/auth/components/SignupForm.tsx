"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { MailCheck, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signUpWithPassword } from "../actions";
import { signupSchema, type SignupInput } from "../schemas";
import { GoogleAuthButton } from "./GoogleAuthButton";
import { SetupNotice } from "./SetupNotice";

export interface SignupFormProps {
  isConfigured: boolean;
}

export function SignupForm({ isConfigured }: SignupFormProps) {
  const router = useRouter();
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [confirmationEmail, setConfirmationEmail] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupInput>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      displayName: "",
      email: "",
      password: "",
      confirmPassword: "",
    },
  });

  async function onSubmit(values: SignupInput) {
    setServerError(null);
    const result = await signUpWithPassword(values);

    if (!result.ok) {
      setServerError(result.error);
      return;
    }

    if (result.data.needsEmailConfirmation) {
      setConfirmationEmail(values.email);
      toast.success("Check your inbox to confirm your email.");
      return;
    }

    toast.success("Account created! Let's personalize your camp.");
    router.push(result.data.redirectTo);
    router.refresh();
  }

  if (confirmationEmail) {
    return (
      <div className="space-y-4 py-2 text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-accent-soft text-accent">
          <MailCheck className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <h2 className="font-display text-[20px] font-bold text-text">Check your email</h2>
          <p className="text-[14px] text-text-muted">
            We sent a confirmation link to{" "}
            <span className="font-medium text-text">{confirmationEmail}</span>. Open it to finish
            setting up your SpeakCamp profile.
          </p>
        </div>
        <Button asChild variant="secondary" className="w-full">
          <Link href="/login">Back to sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <div>
      {!isConfigured && <SetupNotice />}

      <GoogleAuthButton label="Sign up with Google" next="/onboarding" disabled={!isConfigured} />

      <div className="my-5 flex items-center gap-3 text-[12px] uppercase tracking-[0.06em] text-text-faint">
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
        <span>or with email</span>
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
      </div>

      {serverError && (
        <div
          role="alert"
          className="mb-4 rounded-[var(--radius-sm)] border border-danger/35 bg-danger-soft px-3.5 py-2.5 text-[13px] text-danger"
        >
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="signup-name">Your name (optional)</Label>
          <Input
            id="signup-name"
            type="text"
            autoComplete="name"
            placeholder="Abanob"
            aria-invalid={Boolean(errors.displayName)}
            {...register("displayName")}
          />
          {errors.displayName && (
            <p className="text-[12px] text-danger">{errors.displayName.message}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="signup-email">Email</Label>
          <Input
            id="signup-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            aria-invalid={Boolean(errors.email)}
            {...register("email")}
          />
          {errors.email && <p className="text-[12px] text-danger">{errors.email.message}</p>}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="signup-password">Password</Label>
          <Input
            id="signup-password"
            type="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            aria-invalid={Boolean(errors.password)}
            {...register("password")}
          />
          {errors.password && <p className="text-[12px] text-danger">{errors.password.message}</p>}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="signup-confirm">Confirm password</Label>
          <Input
            id="signup-confirm"
            type="password"
            autoComplete="new-password"
            placeholder="Repeat your password"
            aria-invalid={Boolean(errors.confirmPassword)}
            {...register("confirmPassword")}
          />
          {errors.confirmPassword && (
            <p className="text-[12px] text-danger">{errors.confirmPassword.message}</p>
          )}
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="w-full"
          loading={isSubmitting}
          disabled={!isConfigured}
          iconLeft={<UserPlus className="h-4 w-4" strokeWidth={1.75} />}
        >
          Create account
        </Button>
      </form>

      <p className="mt-6 text-center text-[13px] text-text-muted">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
