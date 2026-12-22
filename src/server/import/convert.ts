import "server-only";

import type { JSONContent } from "@tiptap/core";
import { generateJSON } from "@tiptap/html/server";
import mammoth from "mammoth";
import { marked } from "marked";

import { docText, editorExtensions } from "@/lib/editor/extensions";
import {
  checkImportFile,
  fileExtension,
  IMPORT_MAX_BYTES,
  isSupportedExtension,
  titleFromFileName,
} from "@/lib/import-rules";

import { AppError } from "../errors";
import { MAX_CONTENT_CHARS } from "../schemas";

export interface ImportResult {
  title: string;
  content: JSONContent;
}

/** .txt is plain text: every line becomes a paragraph, nothing is interpreted as markup. */
export function textToDoc(text: string): JSONContent {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  return {
    type: "doc",
    content: lines.map((line) =>
      line.length ? { type: "paragraph", content: [{ type: "text", text: line }] } : { type: "paragraph" },
    ),
  };
}

/**
 * HTML → Tiptap JSON through the editor schema. Anything the schema does not
 * define (script, style, iframe, img, tables, inline styles, event handlers)
 * is dropped by the parser. happy-dom runs with JavaScript disabled.
 */
export function htmlToDoc(html: string): JSONContent {
  return generateJSON(html, editorExtensions) as JSONContent;
}

function decodeUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/, "");
  } catch {
    throw new AppError("IMPORT_FAILED", "This file is not valid UTF-8 text.");
  }
}

export async function convertFile(name: string, bytes: Uint8Array): Promise<ImportResult> {
  const problem = checkImportFile({ name, size: bytes.byteLength });
  if (problem) {
    if (!isSupportedExtension(fileExtension(name))) throw new AppError("UNSUPPORTED_FILE", problem);
    if (bytes.byteLength > IMPORT_MAX_BYTES) throw new AppError("PAYLOAD_TOO_LARGE", problem);
    throw new AppError("IMPORT_FAILED", problem); // empty file
  }

  let content: JSONContent;
  switch (fileExtension(name)) {
    case ".txt":
      content = textToDoc(decodeUtf8(bytes));
      break;
    case ".md":
      content = htmlToDoc(await marked.parse(decodeUtf8(bytes), { async: true, gfm: true }));
      break;
    case ".docx": {
      let html: string;
      try {
        // mammoth ignores underline unless mapped explicitly (see its README, "Underline").
        ({ value: html } = await mammoth.convertToHtml(
          { buffer: Buffer.from(bytes) },
          { styleMap: ["u => u"] },
        ));
      } catch {
        throw new AppError("IMPORT_FAILED", "This .docx file could not be read. It may be corrupt or not a Word document.");
      }
      content = htmlToDoc(html);
      break;
    }
    default:
      throw new AppError("UNSUPPORTED_FILE", "Unsupported file type.");
  }

  if (!docText(content).trim()) {
    throw new AppError("IMPORT_FAILED", "This file has no text to import.");
  }
  if (JSON.stringify(content).length > MAX_CONTENT_CHARS) {
    throw new AppError("PAYLOAD_TOO_LARGE", "This file is too large once converted. Try a smaller file.");
  }
  return { title: titleFromFileName(name), content };
}
