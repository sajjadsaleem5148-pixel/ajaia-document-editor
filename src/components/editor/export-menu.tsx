"use client";

import type { Editor } from "@tiptap/react";
import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import { toMarkdown } from "@/lib/editor/markdown";

/** Downloads the current editor content as a .md file (client-side, no server round trip). */
export function ExportMenu({ editor, title }: { editor: Editor; title: string }) {
  function download() {
    const blob = new Blob([toMarkdown(editor.getJSON())], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "document"}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Button variant="outline" size="sm" onClick={download} title="Download as Markdown (.md)">
      <Download aria-hidden />
      <span className="hidden sm:inline">Export .md</span>
    </Button>
  );
}
