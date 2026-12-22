"use client";

import { useQueryClient } from "@tanstack/react-query";
import { FileQuestion, Loader2 } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { AppHeader } from "@/components/app-header";
import { AuthGuard } from "@/components/auth-guard";
import { DocumentEditor } from "@/components/editor/document-editor";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api/client";
import { queryKeys, useDocument } from "@/lib/api/documents";

export default function DocumentPage() {
  return (
    <AuthGuard>
      <EditorPage />
    </AuthGuard>
  );
}

function EditorPage() {
  const { id } = useParams<{ id: string }>();
  const query = useDocument(id);
  const qc = useQueryClient();
  // Bumped on reload so the editor remounts with the server's latest copy.
  const [generation, setGeneration] = useState(0);

  if (query.isPending) {
    return (
      <>
        <AppHeader />
        <div className="flex flex-1 items-center justify-center" role="status">
          <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden />
          <span className="sr-only">Loading document…</span>
        </div>
      </>
    );
  }

  if (query.isError) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <>
        <AppHeader />
        <main className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center" role="alert">
          <FileQuestion className="size-10 text-muted-foreground" aria-hidden />
          <h1 className="text-xl font-semibold">{notFound ? "Document not found" : "Couldn't open this document"}</h1>
          <p className="max-w-md text-sm text-muted-foreground">
            {notFound
              ? "It may have been deleted, or it hasn't been shared with you."
              : query.error.message}
          </p>
          <div className="flex gap-2">
            {!notFound && (
              <Button variant="outline" onClick={() => void query.refetch()}>
                Try again
              </Button>
            )}
            <Button asChild>
              <Link href="/">Back to documents</Link>
            </Button>
          </div>
        </main>
      </>
    );
  }

  return (
    <DocumentEditor
      key={`${query.data.id}:${generation}`}
      doc={query.data}
      onReload={async () => {
        await qc.invalidateQueries({ queryKey: queryKeys.detail(id), exact: true });
        await query.refetch();
        setGeneration((g) => g + 1);
      }}
    />
  );
}
