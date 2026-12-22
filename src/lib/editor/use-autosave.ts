"use client";

import type { JSONContent } from "@tiptap/core";
import { useEffect, useState } from "react";

import { ApiError } from "@/lib/api/client";
import type { DocumentDetail } from "@/lib/api/documents";

import { AutosaveController, type SaveStatus } from "./autosave";

export type { SaveStatus };

export const AUTOSAVE_DELAY_MS = 1000;

export interface Snapshot {
  title: string;
  content: JSONContent;
}

interface Options {
  initialVersion: number;
  /** Reads the latest title and content at the moment a save starts. */
  getSnapshot: () => Snapshot;
  save: (input: Snapshot & { version: number }) => Promise<DocumentDetail>;
  onSaved?: (doc: DocumentDetail) => void;
}

/** React binding for AutosaveController (see autosave.ts for the guarantees). */
export function useAutosave({ initialVersion, getSnapshot, save, onSaved }: Options) {
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [controller] = useState(
    () =>
      new AutosaveController<Snapshot, DocumentDetail>({
        initialVersion,
        delayMs: AUTOSAVE_DELAY_MS,
        getSnapshot,
        save: (snapshot, version) => save({ ...snapshot, version }),
        onSaved,
        isConflict: (error) => error instanceof ApiError && error.status === 409,
        onStatus: (next, message) => {
          setStatus(next);
          setErrorMessage(message);
        },
      }),
  );

  // Hand the controller the latest callbacks after every render.
  useEffect(() => {
    controller.configure({ getSnapshot, save: (snapshot, version) => save({ ...snapshot, version }), onSaved });
  });

  useEffect(() => () => controller.dispose(), [controller]);

  return { status, errorMessage, controller };
}
