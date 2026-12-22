"use client";

import { useQueryClient } from "@tanstack/react-query";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { ArrowLeft, Users } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { AppHeader } from "@/components/app-header";
import { ExportMenu } from "@/components/editor/export-menu";
import { SaveIndicator } from "@/components/editor/save-indicator";
import { ShareDialog } from "@/components/editor/share-dialog";
import { EditorToolbar } from "@/components/editor/toolbar";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { documentsApi, queryKeys, type DocumentDetail } from "@/lib/api/documents";
import { editorExtensions } from "@/lib/editor/extensions";
import { useAutosave } from "@/lib/editor/use-autosave";

const DEFAULT_TITLE = "Untitled document";

interface Props {
  doc: DocumentDetail;
  /** Discards local state and loads the latest server copy. */
  onReload: () => void;
}

export function DocumentEditor({ doc, onReload }: Props) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(doc.title);
  const [sharedWith, setSharedWith] = useState(doc.sharedWith);
  const [confirmReload, setConfirmReload] = useState(false);
  const titleRef = useRef(doc.title);
  const editorRef = useRef<Editor | null>(null);

  const autosave = useAutosave({
    initialVersion: doc.version,
    getSnapshot: () => ({
      title: titleRef.current.trim() || DEFAULT_TITLE,
      content: editorRef.current?.getJSON() ?? doc.content,
    }),
    save: (input) => documentsApi.update(doc.id, input),
    // Keep the dashboard's titles and "last updated" times current.
    onSaved: () => void queryClient.invalidateQueries({ queryKey: queryKeys.list, exact: true }),
  });
  const { controller } = autosave;

  const editor = useEditor({
    extensions: editorExtensions,
    content: doc.content,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: "doc-content",
        "aria-label": "Document body",
        "aria-multiline": "true",
        role: "textbox",
      },
    },
    onUpdate: ({ transaction }) => {
      if (transaction.docChanged) controller.markDirty();
    },
  });

  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  // Ctrl/Cmd+S saves immediately instead of opening the browser's save dialog.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void controller.flush();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [controller]);

  // Warn before closing or reloading the tab with unsaved changes.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (controller.hasUnsavedChanges()) e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [controller]);

  const leave = useCallback(
    (e: React.MouseEvent) => {
      if (controller.hasUnsavedChanges() && !window.confirm("You have unsaved changes. Leave anyway?")) {
        e.preventDefault();
      }
    },
    [controller],
  );

  function requestReload() {
    if (controller.hasUnsavedChanges()) setConfirmReload(true);
    else onReload();
  }

  async function copyText() {
    const text = editor?.getText({ blockSeparator: "\n\n" }) ?? "";
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Your text was copied to the clipboard.");
    } catch {
      toast.error("Couldn't copy automatically. Select the text and copy it manually.");
    }
  }

  const isOwner = doc.role === "owner";

  return (
    <>
      <AppHeader>
        <Link
          href="/"
          onClick={leave}
          className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ArrowLeft className="size-4" aria-hidden />
          <span className="hidden sm:inline">Documents</span>
        </Link>
        <label htmlFor="doc-title" className="sr-only">
          Document title
        </label>
        <input
          id="doc-title"
          value={title}
          maxLength={200}
          placeholder={DEFAULT_TITLE}
          onChange={(e) => {
            setTitle(e.target.value);
            titleRef.current = e.target.value;
            controller.markDirty();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              editor?.commands.focus("start");
            }
          }}
          className="min-w-0 flex-1 truncate rounded-md border border-transparent bg-transparent px-2 py-1 text-base font-medium hover:border-input focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
        />
      </AppHeader>

      <div className="sticky top-14 z-10 border-b bg-muted/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2">
          {editor ? <EditorToolbar editor={editor} /> : <div className="h-10" />}
          <div className="flex items-center gap-2">
            <SaveIndicator
              status={autosave.status}
              errorMessage={autosave.errorMessage}
              onRetry={() => void controller.flush()}
              onReload={requestReload}
            />
            {!isOwner && (
              <Badge variant="secondary" title={`Owned by ${doc.ownerEmail}`}>
                <Users aria-hidden /> Shared by {doc.ownerEmail}
              </Badge>
            )}
            {editor && <ExportMenu editor={editor} title={title || DEFAULT_TITLE} />}
            {isOwner && <ShareDialog docId={doc.id} sharedWith={sharedWith} onChange={setSharedWith} />}
          </div>
        </div>
      </div>

      <main className="flex-1 px-2 py-6 sm:px-4 sm:py-10">
        <article className="mx-auto min-h-[70vh] max-w-[816px] rounded-sm border bg-background px-6 py-10 shadow-sm sm:px-16 sm:py-16">
          {editor ? (
            <EditorContent editor={editor} />
          ) : (
            <p className="text-muted-foreground" role="status">
              Loading editor…
            </p>
          )}
        </article>
      </main>

      <AlertDialog open={confirmReload} onOpenChange={setConfirmReload}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard your unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>
              Someone else saved this document after you opened it. Reloading loads their version and discards the edits
              you haven&apos;t saved. Copy your text first if you want to keep it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => void copyText()}>Copy my text</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setConfirmReload(false);
                onReload();
              }}
            >
              Discard and reload
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
