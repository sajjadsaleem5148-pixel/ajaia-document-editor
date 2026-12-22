import type { JSONContent } from "@tiptap/core";

/**
 * Tiptap JSON → Markdown for "Export as Markdown". Covers every node and mark
 * the editor schema allows. Underline has no Markdown syntax, so it is
 * written as <u>…</u>, which most Markdown renderers accept.
 */
export function toMarkdown(doc: JSONContent): string {
  return blocks(doc.content ?? [], "").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

function escapeText(text: string): string {
  return text.replace(/([\\`*_[\]<>#])/g, "\\$1");
}

function inline(nodes: JSONContent[] = []): string {
  return nodes
    .map((node) => {
      if (node.type === "hardBreak") return "  \n";
      if (node.type !== "text") return "";
      const marks = node.marks ?? [];
      const isCode = marks.some((m) => m.type === "code");
      let text = isCode ? `\`${node.text ?? ""}\`` : escapeText(node.text ?? "");
      for (const mark of marks) {
        if (mark.type === "bold") text = `**${text}**`;
        else if (mark.type === "italic") text = `*${text}*`;
        else if (mark.type === "strike") text = `~~${text}~~`;
        else if (mark.type === "underline") text = `<u>${text}</u>`;
        else if (mark.type === "link" && typeof mark.attrs?.href === "string") text = `[${text}](${mark.attrs.href})`;
      }
      return text;
    })
    .join("");
}

function blocks(nodes: JSONContent[], indent: string): string {
  return nodes.map((node) => block(node, indent)).join("");
}

function block(node: JSONContent, indent: string): string {
  switch (node.type) {
    case "heading":
      return `${indent}${"#".repeat(Number(node.attrs?.level ?? 1))} ${inline(node.content)}\n\n`;
    case "paragraph":
      return `${indent}${inline(node.content)}\n\n`;
    case "blockquote":
      return (
        blocks(node.content ?? [], "")
          .trimEnd()
          .split("\n")
          .map((line) => `${indent}> ${line}`.trimEnd())
          .join("\n") + "\n\n"
      );
    case "codeBlock": {
      const text = (node.content ?? []).map((t) => t.text ?? "").join("");
      return `${indent}\`\`\`${node.attrs?.language ?? ""}\n${text}\n${indent}\`\`\`\n\n`;
    }
    case "horizontalRule":
      return `${indent}---\n\n`;
    case "bulletList":
    case "orderedList": {
      const start = Number(node.attrs?.start ?? 1);
      return (
        (node.content ?? [])
          .map((item, i) => listItem(item, indent, node.type === "orderedList" ? `${start + i}.` : "-"))
          .join("") + "\n"
      );
    }
    default:
      return node.content ? blocks(node.content, indent) : "";
  }
}

function listItem(item: JSONContent, indent: string, marker: string): string {
  const childIndent = indent + " ".repeat(marker.length + 1);
  const [first, ...rest] = item.content ?? [];
  const head = first?.type === "paragraph" ? inline(first.content) : "";
  const tail = (first?.type === "paragraph" ? rest : item.content ?? [])
    .map((child) => block(child, childIndent).replace(/\n\n$/, "\n"))
    .join("");
  return `${indent}${marker} ${head}\n${tail}`;
}
