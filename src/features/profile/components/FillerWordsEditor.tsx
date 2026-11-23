"use client";

import * as React from "react";
import { Plus, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DEFAULT_FILLER_WORDS } from "@/types/domain";

export interface FillerWordsEditorProps {
  value: string[];
  onChange: (next: string[]) => void;
  error?: string;
}

export function FillerWordsEditor({ value, onChange, error }: FillerWordsEditorProps) {
  const [draft, setDraft] = React.useState("");

  function handleAdd() {
    const cleaned = draft.trim();
    if (!cleaned) return;
    if (cleaned.length > 30) return;

    const exists = value.some((item) => item.toLowerCase() === cleaned.toLowerCase());
    if (!exists && value.length < 50) {
      onChange([...value, cleaned]);
    }
    setDraft("");
  }

  function handleRemove(wordToRemove: string) {
    onChange(value.filter((w) => w !== wordToRemove));
  }

  function handleReset() {
    onChange([...DEFAULT_FILLER_WORDS]);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleAdd();
            }
          }}
          placeholder="Add a filler word or phrase (e.g. literally)"
          aria-label="New filler word"
          maxLength={30}
        />
        <div className="flex shrink-0 gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={handleAdd}
            disabled={!draft.trim() || value.length >= 50}
            iconLeft={<Plus className="h-4 w-4" strokeWidth={1.75} />}
          >
            Add
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={handleReset}
            iconLeft={<RotateCcw className="h-4 w-4" strokeWidth={1.75} />}
          >
            Reset
          </Button>
        </div>
      </div>

      {value.length === 0 ? (
        <p className="rounded-[var(--radius-sm)] border border-dashed border-border p-3 text-[13px] text-text-muted">
          No filler words tracked. Add words above or click Reset to restore the default list.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2" role="list" aria-label="Tracked filler words">
          {value.map((word) => (
            <span
              key={word}
              role="listitem"
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-border bg-surface-2 px-2.5 py-1 text-[13px] font-medium text-text"
            >
              <span>{word}</span>
              <button
                type="button"
                onClick={() => handleRemove(word)}
                aria-label={`Remove filler word ${word}`}
                className="rounded-full p-0.5 text-text-muted transition-colors hover:bg-surface hover:text-danger cursor-pointer"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}

      <p className="text-[12px] text-text-faint">
        Tracking <span className="font-num font-semibold text-text-muted">{value.length}</span> / 50
        fillers. Ambiguous words like &ldquo;like&rdquo; or &ldquo;so&rdquo; are only counted when
        used as fillers in context.
      </p>

      {error && <p className="text-[12px] text-danger">{error}</p>}
    </div>
  );
}
