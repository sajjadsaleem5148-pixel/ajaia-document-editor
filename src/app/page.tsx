"use client";

import { FileText, Loader2, MoreVertical, Plus, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { AppHeader } from "@/components/app-header";
import { AuthGuard } from "@/components/auth-guard";
import { ImportButton } from "@/components/import-button";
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
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useCreateDocument,
  useDeleteDocument,
  useDocumentList,
  type DocumentSummary,
} from "@/lib/api/documents";
import { absoluteTime, relativeTime } from "@/lib/format";
import { IMPORT_HELP } from "@/lib/import-rules";

export default function DashboardPage() {
  return (
    <AuthGuard>
      <AppHeader />
      <Dashboard />
    </AuthGuard>
  );
}

function Dashboard() {
  const router = useRouter();
  const list = useDocumentList();
  const create = useCreateDocument();
  const [toDelete, setToDelete] = useState<DocumentSummary | null>(null);

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Documents</h1>
          <p className="mt-1 text-sm text-muted-foreground">{IMPORT_HELP}</p>
        </div>
        <div className="flex gap-2">
          <ImportButton />
          <Button
            onClick={() =>
              create.mutate(
                {},
                {
                  onSuccess: (doc) => router.push(`/documents/${doc.id}`),
                  onError: (e) => toast.error(e.message),
                },
              )
            }
            disabled={create.isPending}
          >
            {create.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
            New document
          </Button>
        </div>
      </div>

      {list.isPending ? (
        <ListSkeleton />
      ) : list.isError ? (
        <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-6">
          <p className="font-medium">Couldn&apos;t load your documents.</p>
          <p className="mt-1 text-sm text-muted-foreground">{list.error.message}</p>
          <Button className="mt-4" variant="outline" onClick={() => void list.refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        <div className="space-y-10">
          <Section
            title="My documents"
            docs={list.data.owned}
            empty="You have no documents yet. Create one or import a file to get started."
            onDelete={setToDelete}
          />
          <Section
            title="Shared with me"
            docs={list.data.shared}
            empty="Nothing has been shared with you yet."
            onDelete={setToDelete}
          />
        </div>
      )}

      <DeleteDialog doc={toDelete} onClose={() => setToDelete(null)} />
    </main>
  );
}

function Section({
  title,
  docs,
  empty,
  onDelete,
}: {
  title: string;
  docs: DocumentSummary[];
  empty: string;
  onDelete: (doc: DocumentSummary) => void;
}) {
  const headingId = `${title.toLowerCase().replace(/\W+/g, "-")}-heading`;
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className="mb-3 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
        {title} <span className="font-normal">({docs.length})</span>
      </h2>
      {docs.length === 0 ? (
        <p className="rounded-lg border border-dashed bg-background p-6 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="divide-y rounded-lg border bg-background">
          {docs.map((doc) => (
            <DocumentRow key={doc.id} doc={doc} onDelete={onDelete} />
          ))}
        </ul>
      )}
    </section>
  );
}

function DocumentRow({ doc, onDelete }: { doc: DocumentSummary; onDelete: (doc: DocumentSummary) => void }) {
  const isOwner = doc.role === "owner";
  return (
    <li className="group relative flex items-center gap-3 px-4 py-3 hover:bg-muted/50">
      <FileText className="size-5 shrink-0 text-blue-600" aria-hidden />
      <div className="min-w-0 flex-1">
        <Link
          href={`/documents/${doc.id}`}
          className="block truncate font-medium after:absolute after:inset-0 focus-visible:outline-none after:focus-visible:rounded-lg after:focus-visible:ring-2 after:focus-visible:ring-ring"
        >
          {doc.title}
        </Link>
        <p className="truncate text-xs text-muted-foreground">
          {isOwner ? "Owned by you" : (
            <>
              <Users className="mr-1 inline size-3" aria-hidden />
              Owner: {doc.ownerEmail}
            </>
          )}
          <span aria-hidden> · </span>
          <time dateTime={doc.updatedAt} title={absoluteTime(doc.updatedAt)}>
            Updated {relativeTime(doc.updatedAt)}
          </time>
        </p>
      </div>
      {isOwner && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="relative z-10" aria-label={`Actions for ${doc.title}`}>
              <MoreVertical aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem variant="destructive" onSelect={() => onDelete(doc)}>
              <Trash2 aria-hidden />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </li>
  );
}

function DeleteDialog({ doc, onClose }: { doc: DocumentSummary | null; onClose: () => void }) {
  const remove = useDeleteDocument();
  return (
    <AlertDialog open={doc !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete &ldquo;{doc?.title}&rdquo;?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently deletes the document for you and everyone it is shared with. This cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={remove.isPending}
            onClick={(e) => {
              e.preventDefault();
              if (!doc) return;
              remove.mutate(doc.id, {
                onSuccess: () => {
                  toast.success(`Deleted "${doc.title}".`);
                  onClose();
                },
                onError: (err) => toast.error(err.message),
              });
            }}
          >
            {remove.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-3" role="status" aria-label="Loading documents">
      {Array.from({ length: 4 }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full" />
      ))}
    </div>
  );
}
