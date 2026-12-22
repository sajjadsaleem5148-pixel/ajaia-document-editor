import { afterEach, beforeEach, describe, expect, it } from "vitest";

import * as docRoute from "@/app/api/documents/[id]/route";
import * as importRoute from "@/app/api/documents/import/route";
import { setDepsForTesting } from "@/server/context";
import { AppError } from "@/server/errors";
import { convertFile } from "@/server/import/convert";
import { checkImportFile, IMPORT_MAX_BYTES, titleFromFileName } from "@/lib/import-rules";

import { makeDocx, utf8, w } from "./fixtures";
import { ALICE, BOB, call, setupTestDeps } from "./helpers";

type Node = { type: string; attrs?: Record<string, unknown>; marks?: { type: string }[]; text?: string; content?: Node[] };

/** Flattens a Tiptap tree for easy assertions. */
function nodes(doc: Node): Node[] {
  return [doc, ...(doc.content ?? []).flatMap(nodes)];
}
const textWithMark = (doc: Node, mark: string) =>
  nodes(doc)
    .filter((n) => n.type === "text" && n.marks?.some((m) => m.type === mark))
    .map((n) => n.text);

async function convertError(name: string, bytes: Uint8Array) {
  try {
    await convertFile(name, bytes);
  } catch (error) {
    if (error instanceof AppError) return error;
    throw error;
  }
  throw new Error("expected conversion to fail");
}

describe("markdown import", () => {
  const md = `# Project plan

Some **bold**, *italic* and a [link](https://example.com).

## Steps

- first item
- second item

1. one
2. two

<script>alert("xss")</script>
<img src="x" onerror="alert(1)">
<u>underlined</u>
`;

  it("keeps headings, marks and lists", async () => {
    const { title, content } = await convertFile("project_plan.md", utf8(md));
    const all = nodes(content as Node);
    expect(title).toBe("project plan");
    expect(all.filter((n) => n.type === "heading").map((n) => n.attrs?.level)).toEqual([1, 2]);
    expect(textWithMark(content as Node, "bold")).toEqual(["bold"]);
    expect(textWithMark(content as Node, "italic")).toEqual(["italic"]);
    expect(textWithMark(content as Node, "underline")).toEqual(["underlined"]);
    expect(textWithMark(content as Node, "link")).toEqual(["link"]);
    expect(all.filter((n) => n.type === "bulletList")).toHaveLength(1);
    expect(all.filter((n) => n.type === "orderedList")).toHaveLength(1);
    expect(all.filter((n) => n.type === "listItem")).toHaveLength(4);
  });

  it("drops scripts, images and event handlers", async () => {
    const { content } = await convertFile("x.md", utf8(md));
    const json = JSON.stringify(content);
    expect(json).not.toMatch(/script|alert|onerror|"image"|"img"/i);
  });
});

describe("docx import", () => {
  it("keeps headings and bold/italic/underline", async () => {
    const bytes = await makeDocx(
      w.heading1("Quarterly report") +
        w.para(w.run("Plain, "), w.run("bold", w.bold), w.run(", "), w.run("italic", w.italic), w.run(" and "), w.run("underlined", w.underline)),
    );
    const { title, content } = await convertFile("Report.docx", bytes);
    expect(title).toBe("Report");
    const heading = nodes(content as Node).find((n) => n.type === "heading");
    expect(heading?.attrs?.level).toBe(1);
    expect(textWithMark(content as Node, "bold")).toEqual(["bold"]);
    expect(textWithMark(content as Node, "italic")).toEqual(["italic"]);
    expect(textWithMark(content as Node, "underline")).toEqual(["underlined"]);
  });

  it("rejects a corrupt .docx with a clear message", async () => {
    const err = await convertError("broken.docx", utf8("this is not a zip file"));
    expect(err.code).toBe("IMPORT_FAILED");
    expect(err.message).toMatch(/could not be read/);
  });

  it("rejects a .docx with no text", async () => {
    const err = await convertError("blank.docx", await makeDocx(w.para()));
    expect(err.message).toMatch(/no text/);
  });
});

describe("txt import", () => {
  it("treats text as plain text, one paragraph per line", async () => {
    const { content } = await convertFile("notes.txt", utf8("# not a heading\r\n**not bold**\n\n<b>literal</b>"));
    const all = nodes(content as Node);
    expect(all.some((n) => n.type === "heading")).toBe(false);
    expect(all.some((n) => n.marks?.length)).toBe(false);
    expect(all.filter((n) => n.type === "paragraph")).toHaveLength(4);
    expect(all.filter((n) => n.type === "text").map((n) => n.text)).toEqual([
      "# not a heading",
      "**not bold**",
      "<b>literal</b>",
    ]);
  });

  it("rejects whitespace-only files", async () => {
    const err = await convertError("blank.txt", utf8("   \n\n  "));
    expect(err.message).toMatch(/no text/);
  });

  it("rejects invalid UTF-8", async () => {
    const err = await convertError("binary.txt", new Uint8Array([0xff, 0xfe, 0xfd, 0x00]));
    expect(err.code).toBe("IMPORT_FAILED");
  });
});

describe("file checks", () => {
  it("rejects unsupported extensions", async () => {
    for (const name of ["photo.png", "doc.pdf", "old.doc", "noext", "page.html"]) {
      expect(checkImportFile({ name, size: 10 })).toMatch(/not supported/);
      expect((await convertError(name, utf8("hello"))).code).toBe("UNSUPPORTED_FILE");
    }
  });

  it("rejects files over 1 MB", async () => {
    expect(checkImportFile({ name: "big.txt", size: IMPORT_MAX_BYTES + 1 })).toMatch(/larger than 1 MB/);
    expect(checkImportFile({ name: "ok.txt", size: IMPORT_MAX_BYTES })).toBeNull();
    const err = await convertError("big.md", new Uint8Array(IMPORT_MAX_BYTES + 1).fill(97));
    expect(err.code).toBe("PAYLOAD_TOO_LARGE");
    expect(err.status).toBe(413);
  });

  it("rejects empty files", () => {
    expect(checkImportFile({ name: "empty.md", size: 0 })).toMatch(/empty/);
  });

  it("accepts extensions case-insensitively", () => {
    expect(checkImportFile({ name: "README.MD", size: 5 })).toBeNull();
  });

  it("derives titles from file names", () => {
    expect(titleFromFileName("my_notes.final.md")).toBe("my notes.final");
    expect(titleFromFileName(".md")).toBe("Imported document");
  });
});

describe("POST /api/documents/import", () => {
  beforeEach(async () => {
    await setupTestDeps();
  });
  afterEach(() => setDepsForTesting(null));

  const upload = (user: typeof ALICE | null, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return call(importRoute.POST, user, { method: "POST", form });
  };

  it("creates a new document owned by the uploader", async () => {
    const res = await upload(ALICE, new File(["# Hello\n\nWorld **bold**"], "hello.md"));
    expect(res.status).toBe(201);
    expect(res.json).toMatchObject({ title: "hello", role: "owner", version: 1 });

    const read = await call(docRoute.GET, ALICE, { params: { id: res.json.id } });
    expect(read.json.content.content[0]).toMatchObject({ type: "heading", attrs: { level: 1 } });
    // Imported documents are private until shared.
    expect((await call(docRoute.GET, BOB, { params: { id: res.json.id } })).status).toBe(404);
  });

  it("imports a .docx upload", async () => {
    const bytes = await makeDocx(w.para(w.run("From Word", w.bold)));
    const res = await upload(ALICE, new File([bytes as BlobPart], "word.docx"));
    expect(res.status).toBe(201);
    expect(JSON.stringify(res.json.content)).toContain("From Word");
  });

  it("rejects unsupported files with 415", async () => {
    const res = await upload(ALICE, new File(["x"], "image.png"));
    expect(res.status).toBe(415);
    expect(res.json.error.code).toBe("UNSUPPORTED_FILE");
  });

  it("rejects oversized files with 413", async () => {
    const res = await upload(ALICE, new File([new Uint8Array(IMPORT_MAX_BYTES + 1)], "big.txt"));
    expect(res.status).toBe(413);
    expect(res.json.error.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("requires a file field", async () => {
    const res = await call(importRoute.POST, ALICE, { method: "POST", form: new FormData() });
    expect(res.status).toBe(400);
  });

  it("requires authentication", async () => {
    expect((await upload(null, new File(["hi"], "a.txt"))).status).toBe(401);
  });
});
