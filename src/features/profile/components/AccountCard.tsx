"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Download, KeyRound, LogOut, Shield, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { requestPasswordReset, signOut } from "@/features/auth/actions";

export interface AccountCardProps {
  email: string | null;
}

export function AccountCard({ email }: AccountCardProps) {
  const router = useRouter();
  const [sendingReset, setSendingReset] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false);
  const [confirmText, setConfirmText] = React.useState("");
  const [deletingAccount, setDeletingAccount] = React.useState(false);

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

  async function handleExportJson() {
    setExporting(true);
    try {
      const res = await fetch("/api/account/export", { cache: "no-store" });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(errBody.error ?? "Could not export your data.");
        return;
      }

      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const filenameMatch = /filename="([^"]+)"/.exec(disposition);
      const filename = filenameMatch?.[1] ?? "speakcamp-export.json";

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);

      toast.success("Personal archive exported as JSON.");
    } catch {
      toast.error("Network error while exporting data.");
    } finally {
      setExporting(false);
    }
  }

  async function handleDeleteAccount() {
    if (confirmText.trim() !== "DELETE") {
      toast.error('Type "DELETE" in all caps to confirm.');
      return;
    }

    setDeletingAccount(true);
    try {
      const res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: "DELETE" }),
      });

      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error(body.error ?? "Could not delete your account.");
        setDeletingAccount(false);
        return;
      }

      toast.success("Your account and speaking archive have been permanently deleted.");
      setDeleteDialogOpen(false);
      router.push("/login?deleted=1");
      router.refresh();
    } catch {
      toast.error("Network error while deleting your account.");
      setDeletingAccount(false);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    await signOut();
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-primary" strokeWidth={1.75} aria-hidden="true" />
            Account, Data &amp; Security
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Sign in & password */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <p className="text-[14px] font-medium text-text">Signed in as {email ?? "Camper"}</p>
              <p className="text-[12px] text-text-muted">
                Manage your credentials or sign out on this device.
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
                variant="outline"
                loading={signingOut}
                onClick={handleSignOut}
                iconLeft={<LogOut className="h-4 w-4" strokeWidth={1.75} />}
              >
                Sign out
              </Button>
            </div>
          </div>

          {/* Data portability & permanent deletion */}
          <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <p className="text-[14px] font-medium text-text">Your speaking archive</p>
              <p className="text-[12px] text-text-muted">
                Download every camp, session, transcript, metric, and mistake as JSON — or permanently
                erase your account and stored audio.
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <Button
                type="button"
                variant="secondary"
                loading={exporting}
                onClick={() => void handleExportJson()}
                iconLeft={<Download className="h-4 w-4" strokeWidth={1.75} />}
              >
                Export data (JSON)
              </Button>
              <Button
                type="button"
                variant="danger"
                onClick={() => {
                  setConfirmText("");
                  setDeleteDialogOpen(true);
                }}
                iconLeft={<Trash2 className="h-4 w-4" strokeWidth={1.75} />}
              >
                Delete account
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-danger">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              Delete your SpeakCamp account?
            </DialogTitle>
            <DialogDescription>
              This permanently deletes your profile, all camps, practice sessions, transcripts,
              metrics, mistakes, and private audio recordings. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2">
            <label htmlFor="delete-confirm-input" className="text-[13px] font-medium text-text">
              Type <span className="font-mono font-bold text-danger">DELETE</span> to confirm:
            </label>
            <Input
              id="delete-confirm-input"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="DELETE"
              autoComplete="off"
              disabled={deletingAccount}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDeleteDialogOpen(false)}
              disabled={deletingAccount}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={deletingAccount}
              disabled={confirmText.trim() !== "DELETE"}
              onClick={() => void handleDeleteAccount()}
              iconLeft={<Trash2 className="h-4 w-4" />}
            >
              Permanently delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
