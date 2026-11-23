"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { LogIn } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signInWithPassword } from "../actions";
import { loginSchema, type LoginInput } from "../schemas";
import { GoogleAuthButton } from "./GoogleAuthButton";
import { SetupNotice } from "./SetupNotice";

export interface LoginFormProps {
  next?: string;
  initialError?: string;
  isConfigured: boolean;
}

export function LoginForm({ next = "/today", initialError, isConfigured }: LoginFormProps) {
  const router = useRouter();
  const [serverError, setServerError] = React.useState<string | null>(initialError ?? null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "", next },
  });

  async function onSubmit(values: LoginInput) {
    setServerError(null);
    const result = await signInWithPassword({ ...values, next });

    if (!result.ok) {
      setServerError(result.error);
      return;
    }

    toast.success("Welcome back to SpeakCamp!");
    router.push(result.data.redirectTo);
    router.refresh();
  }

  return (
    <div>
      {!isConfigured && <SetupNotice />}

      <GoogleAuthButton label="Continue with Google" next={next} disabled={!isConfigured} />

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
          <Label htmlFor="login-email">Email</Label>
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? "login-email-error" : undefined}
            {...register("email")}
          />
          {errors.email && (
            <p id="login-email-error" className="text-[12px] text-danger">
              {errors.email.message}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="login-password">Password</Label>
            <Link
              href="/forgot-password"
              className="text-[12px] font-medium text-primary hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <Input
            id="login-password"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            aria-invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? "login-password-error" : undefined}
            {...register("password")}
          />
          {errors.password && (
            <p id="login-password-error" className="text-[12px] text-danger">
              {errors.password.message}
            </p>
          )}
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="w-full"
          loading={isSubmitting}
          disabled={!isConfigured}
          iconLeft={<LogIn className="h-4 w-4" strokeWidth={1.75} />}
        >
          Sign in
        </Button>
      </form>

      <p className="mt-6 text-center text-[13px] text-text-muted">
        New to SpeakCamp?{" "}
        <Link href="/signup" className="font-semibold text-primary hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}
