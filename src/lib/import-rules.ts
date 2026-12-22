/** Import limits shared by the browser (early feedback) and the server (enforcement). */
export const IMPORT_MAX_BYTES = 1024 * 1024; // 1 MB
export const IMPORT_EXTENSIONS = [".txt", ".md", ".docx"] as const;
export type ImportExtension = (typeof IMPORT_EXTENSIONS)[number];

export const IMPORT_ACCEPT = ".txt,.md,.docx,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export const IMPORT_HELP =
  "Supported: .txt, .md and .docx up to 1 MB. Images and complex Word formatting (tables, colors, fonts) are not preserved.";

export function fileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot).toLowerCase();
}

export function isSupportedExtension(ext: string): ext is ImportExtension {
  return (IMPORT_EXTENSIONS as readonly string[]).includes(ext);
}

/** Returns a user-facing error, or null if the file may be uploaded. */
export function checkImportFile(file: { name: string; size: number }): string | null {
  const ext = fileExtension(file.name);
  if (!isSupportedExtension(ext)) {
    return `"${file.name}" is not supported. Choose a .txt, .md or .docx file.`;
  }
  if (file.size === 0) return `"${file.name}" is empty.`;
  if (file.size > IMPORT_MAX_BYTES) return `"${file.name}" is larger than 1 MB.`;
  return null;
}

/** Document title derived from a file name: extension removed, trimmed, capped. */
export function titleFromFileName(name: string): string {
  const ext = fileExtension(name);
  const base = (ext ? name.slice(0, -ext.length) : name).replace(/[_]+/g, " ").trim();
  return (base || "Imported document").slice(0, 200);
}
