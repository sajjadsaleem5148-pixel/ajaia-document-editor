import { getSchema, type Extensions } from "@tiptap/core";
import { Node as PMNode } from "@tiptap/pm/model";
import StarterKit from "@tiptap/starter-kit";

/**
 * The single editor schema, shared by the browser editor and the server.
 * Import converts HTML through this schema, so anything it does not define
 * (scripts, images, tables, styles) is dropped.
 */
export const editorExtensions: Extensions = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
  }),
];

export const editorSchema = getSchema(editorExtensions);

export const EMPTY_DOC = { type: "doc", content: [{ type: "paragraph" }] } as const;

/**
 * Returns true when `json` is a structurally valid document for the editor
 * schema (known node types, allowed nesting, known marks).
 */
export function isValidDocJson(json: unknown): boolean {
  try {
    const node = PMNode.fromJSON(editorSchema, json as Record<string, unknown>);
    node.check();
    return node.type.name === "doc";
  } catch {
    return false;
  }
}

/** Plain text of a Tiptap JSON document; used to reject empty imports. */
export function docText(json: unknown): string {
  try {
    return PMNode.fromJSON(editorSchema, json as Record<string, unknown>).textContent;
  } catch {
    return "";
  }
}
