"use client";

import { AlertTriangle, Check, CloudOff, Loader2, Pencil } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { SaveStatus } from "@/lib/editor/use-autosave";

interface Props {
  status: SaveStatus;
  errorMessage: string | null;
  onRetry: () => void;
  onReload: () => void;
}

/** Live region so screen readers hear "Saving…", "Saved", failures and conflicts. */
export function SaveIndicator({ status, errorMessage, onRetry, onReload }: Props) {
  return (
    <div className="flex items-center gap-2 text-sm" aria-live="polite" data-testid="save-status" data-status={status}>
      {status === "saving" && (
        <span className="flex items-center gap-1 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Saving…
        </span>
      )}
      {status === "saved" && (
        <span className="flex items-center gap-1 text-muted-foreground">
          <Check className="size-4" aria-hidden /> Saved
        </span>
      )}
      {status === "dirty" && (
        <span className="flex items-center gap-1 text-muted-foreground">
          <Pencil className="size-4" aria-hidden /> Unsaved changes
        </span>
      )}
      {status === "error" && (
        <span className="flex items-center gap-2 text-destructive" role="alert">
          <CloudOff className="size-4" aria-hidden />
          <span className="hidden sm:inline" title={errorMessage ?? undefined}>Save failed</span>
          <Button size="sm" variant="outline" onClick={onRetry}>
            Retry
          </Button>
        </span>
      )}
      {status === "conflict" && (
        <span className="flex items-center gap-2 text-amber-700" role="alert">
          <AlertTriangle className="size-4" aria-hidden />
          <span className="hidden sm:inline">Edited elsewhere</span>
          <Button size="sm" variant="outline" onClick={onReload}>
            Reload
          </Button>
        </span>
      )}
    </div>
  );
}
