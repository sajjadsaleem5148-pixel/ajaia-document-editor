import { describe, expect, it } from "vitest";

import { toMarkdown } from "@/lib/editor/markdown";
import { convertFile } from "@/server/import/convert";

import { utf8 } from "./fixtures";

describe("toMarkdown", () => {
  it("serializes headings, marks and lists", () => {
    const md = toMarkdown({
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Title" }] },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "a " },
            { type: "text", text: "b", marks: [{ type: "bold" }] },
            { type: "text", text: " " },
            { type: "text", text: "c", marks: [{ type: "italic" }] },
            { type: "text", text: " " },
            { type: "text", text: "d", marks: [{ type: "underline" }] },
          ],
        },
        {
          type: "bulletList",
          content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "x" }] }] }],
        },
        {
          type: "orderedList",
          attrs: { start: 1 },
          content: [
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "one" }] }] },
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "two" }] }] },
          ],
        },
      ],
    });
    expect(md).toBe("## Title\n\na **b** *c* <u>d</u>\n\n- x\n\n1. one\n2. two\n");
  });

  it("escapes Markdown characters in plain text", () => {
    const md = toMarkdown({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "# *not* a heading" }] }] });
    expect(md).toBe("\\# \\*not\\* a heading\n");
  });

  it("round-trips through import", async () => {
    const source = "# Plan\n\nSome **bold** and *italic*.\n\n- one\n- two\n";
    const { content } = await convertFile("plan.md", utf8(source));
    expect(toMarkdown(content)).toBe(source);
  });
});
