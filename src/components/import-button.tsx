"use client";

import { Loader2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useImportDocument } from "@/lib/api/documents";
import { checkImportFile, IMPORT_ACCEPT, IMPORT_HELP } from "@/lib/import-rules";

/** Picks a .txt/.md/.docx file, checks it locally, uploads it and opens the new document. */
export function ImportButton() {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const importDoc = useImportDocument();

  function onFile(file: File | undefined) {
    if (!file) return;
    const problem = checkImportFile(file);
    if (problem) {
      toast.error(problem, { description: IMPORT_HELP });
      return;
    }
    importDoc.mutate(file, {
      onSuccess: (doc) => {
        toast.success(`Imported "${doc.title}".`);
        router.push(`/documents/${doc.id}`);
      },
      onError: (error) => toast.error(error.message, { description: IMPORT_HELP }),
    });
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept={IMPORT_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        data-testid="import-input"
        onChange={(e) => {
          onFile(e.target.files?.[0]);
          e.target.value = ""; // allow re-selecting the same file
        }}
      />
      <Button
        variant="outline"
        onClick={() => input.current?.click()}
        disabled={importDoc.isPending}
        title={IMPORT_HELP}
      >
        {importDoc.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Upload aria-hidden />}
        Import file
      </Button>
    </>
  );
}
