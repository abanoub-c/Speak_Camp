"use client";

import * as React from "react";
import { KeyRound, LogOut, Shield } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requestPasswordReset, signOut } from "@/features/auth/actions";

export interface AccountCardProps {
  email: string | null;
}

export function AccountCard({ email }: AccountCardProps) {
  const [sendingReset, setSendingReset] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);

  async function handleSendReset() {
    if (!email) {
      toast.error("No email address associated with this account.");
      return;
    }

    setSendingReset(true);
    const result = await requestPasswordReset({ email });
    setSendingReset(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    toast.success("Password reset link sent to your email.");
  }

  async function handleSignOut() {
    setSigningOut(true);
    await signOut();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-primary" strokeWidth={1.75} aria-hidden="true" />
          Account &amp; Security
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-0.5">
          <p className="text-[14px] font-medium text-text">Signed in as {email ?? "Camper"}</p>
          <p className="text-[12px] text-text-muted">
            JSON data export and account deletion will be added in Phase 11.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {email && (
            <Button
              type="button"
              variant="secondary"
              loading={sendingReset}
              onClick={handleSendReset}
              iconLeft={<KeyRound className="h-4 w-4" strokeWidth={1.75} />}
            >
              Reset password
            </Button>
          )}
          <Button
            type="button"
            variant="danger"
            loading={signingOut}
            onClick={handleSignOut}
            iconLeft={<LogOut className="h-4 w-4" strokeWidth={1.75} />}
          >
            Sign out
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
