"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { CAMP_COLORS } from "@/features/camps/constants";
import { cn } from "@/lib/utils";
import type { CampColorKey, CategoryRecord } from "@/types/domain";
import { createCustomCategoryAction } from "../actions";
import { CATEGORY_ICON_CHOICES } from "../lib/patterns";

export interface CreateCategoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (category: CategoryRecord) => void;
}

export function CreateCategoryDialog({
  open,
  onOpenChange,
  onCreated,
}: CreateCategoryDialogProps) {
  const [name, setName] = React.useState("");
  const [icon, setIcon] = React.useState<string>("💬");
  const [color, setColor] = React.useState<CampColorKey>("ember");
  const [submitting, setSubmitting] = React.useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Please enter a category name.");
      return;
    }

    setSubmitting(true);
    const res = await createCustomCategoryAction({ name: name.trim(), icon, color });
    setSubmitting(false);

    if (!res.success || !res.data) {
      toast.error(res.error ?? "Could not create category.");
      return;
    }

    toast.success(`Category "${res.data.name}" created!`);
    setName("");
    setIcon("💬");
    setColor("ember");
    onCreated(res.data);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
          <DialogHeader>
            <DialogTitle>Create custom category</DialogTitle>
            <DialogDescription>
              Organize your own Repeat Talk prompts around your career, exams, or personal interests.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="custom-category-name">Category name</Label>
              <Input
                id="custom-category-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. IELTS Part 2, Startup Pitches, Medical English…"
                maxLength={80}
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <Label>Icon</Label>
              <div className="grid grid-cols-8 gap-1.5">
                {CATEGORY_ICON_CHOICES.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    aria-pressed={icon === emoji}
                    onClick={() => setIcon(emoji)}
                    className={cn(
                      "flex h-9 items-center justify-center rounded-[var(--radius-sm)] border text-[18px] transition-colors",
                      icon === emoji
                        ? "border-primary bg-primary-soft"
                        : "border-border bg-bg-subtle hover:border-text-faint",
                    )}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Accent color</Label>
              <div className="flex flex-wrap gap-2">
                {CAMP_COLORS.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    aria-pressed={color === c.key}
                    onClick={() => setColor(c.key)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-medium transition-colors",
                      color === c.key
                        ? "border-primary bg-primary-soft text-text"
                        : "border-border bg-bg-subtle text-text-muted hover:text-text",
                    )}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: c.cssVar }}
                      aria-hidden="true"
                    />
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Create category
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
