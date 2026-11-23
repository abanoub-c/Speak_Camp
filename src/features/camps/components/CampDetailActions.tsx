"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, Flag, Pause, Pencil, Play, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CampStatus } from "@/types/domain";
import { deleteCamp, duplicateCamp, endCampEarly, togglePauseCamp } from "../actions";

export interface CampDetailActionsProps {
  campId: string;
  campName: string;
  effectiveStatus: CampStatus;
}

export function CampDetailActions({
  campId,
  campName,
  effectiveStatus,
}: CampDetailActionsProps) {
  const router = useRouter();
  const [busyAction, setBusyAction] = React.useState<
    null | "pause" | "duplicate" | "end" | "delete"
  >(null);
  const [endDialogOpen, setEndDialogOpen] = React.useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false);

  const isPaused = effectiveStatus === "paused";
  const canPauseOrEnd =
    effectiveStatus === "active" ||
    effectiveStatus === "scheduled" ||
    effectiveStatus === "paused";

  async function handleTogglePause() {
    setBusyAction("pause");
    try {
      const res = await togglePauseCamp(campId);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.data.status === "paused" ? "Camp paused." : "Camp resumed!");
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDuplicate() {
    setBusyAction("duplicate");
    try {
      const res = await duplicateCamp(campId);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Camp duplicated starting today!");
      router.push(`/camps/${res.data.campId}`);
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleEndEarly() {
    setBusyAction("end");
    try {
      const res = await endCampEarly(campId);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setEndDialogOpen(false);
      toast.success("Camp ended early and saved to your history.");
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDelete() {
    setBusyAction("delete");
    try {
      const res = await deleteCamp(campId);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setDeleteDialogOpen(false);
      toast.success("Camp deleted.");
      router.push("/camps");
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" asChild>
          <Link href={`/camps/${campId}/edit`}>
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            Edit
          </Link>
        </Button>

        {canPauseOrEnd && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={busyAction === "pause"}
            disabled={busyAction !== null && busyAction !== "pause"}
            onClick={handleTogglePause}
            iconLeft={
              isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />
            }
          >
            {isPaused ? "Resume" : "Pause"}
          </Button>
        )}

        <Button
          type="button"
          variant="secondary"
          size="sm"
          loading={busyAction === "duplicate"}
          disabled={busyAction !== null && busyAction !== "duplicate"}
          onClick={handleDuplicate}
          iconLeft={<Copy className="h-3.5 w-3.5" />}
        >
          Duplicate
        </Button>

        {canPauseOrEnd && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busyAction !== null}
            onClick={() => setEndDialogOpen(true)}
            iconLeft={<Flag className="h-3.5 w-3.5" />}
          >
            End early
          </Button>
        )}

        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busyAction !== null}
          onClick={() => setDeleteDialogOpen(true)}
          aria-label={`Delete ${campName}`}
          className="text-text-muted hover:text-danger"
          iconLeft={<Trash2 className="h-3.5 w-3.5" />}
        >
          Delete
        </Button>
      </div>

      {/* End Early Confirmation Dialog */}
      <Dialog open={endDialogOpen} onOpenChange={setEndDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>End &ldquo;{campName}&rdquo; early?</DialogTitle>
            <DialogDescription>
              This marks the camp as ended early and moves it out of your active practice list. All
              settings, goals, and recorded history remain saved forever, and you can duplicate the
              camp anytime.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setEndDialogOpen(false)}
              disabled={busyAction === "end"}
            >
              Keep going
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={busyAction === "end"}
              onClick={handleEndEarly}
            >
              End camp early
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete &ldquo;{campName}&rdquo;?</DialogTitle>
            <DialogDescription>
              This permanently removes the camp, its exercise settings, and its metric goals. This
              action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDeleteDialogOpen(false)}
              disabled={busyAction === "delete"}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={busyAction === "delete"}
              onClick={handleDelete}
            >
              Delete permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
