"use client";

import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import {
  Bold,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Pilcrow,
  Redo2,
  Underline,
  Undo2,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const shortcut = (keys: string) => (isMac() ? keys.replace(/Mod/g, "⌘").replace(/Alt/g, "⌥") : keys.replace(/Mod/g, "Ctrl"));

interface ToolButtonProps {
  label: string;
  keys: string;
  icon: LucideIcon;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

function ToolButton({ label, keys, icon: Icon, active, disabled, onClick }: ToolButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          aria-pressed={active === undefined ? undefined : active}
          aria-keyshortcuts={keys.replace(/Mod/g, "Control")}
          disabled={disabled}
          // Keep the editor's selection when clicking a toolbar button.
          onMouseDown={(e) => e.preventDefault()}
          onClick={onClick}
          className={cn(active && "bg-blue-100 text-blue-700 hover:bg-blue-100 hover:text-blue-700")}
        >
          <Icon aria-hidden />
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {label} <span className="opacity-70">({shortcut(keys)})</span>
      </TooltipContent>
    </Tooltip>
  );
}

export function EditorToolbar({ editor }: { editor: Editor }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      h1: e.isActive("heading", { level: 1 }),
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      paragraph: e.isActive("paragraph"),
      bulletList: e.isActive("bulletList"),
      orderedList: e.isActive("orderedList"),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });

  const chain = () => editor.chain().focus();

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="flex flex-wrap items-center gap-0.5 rounded-lg border bg-background p-1 shadow-xs"
    >
      <ToolButton label="Undo" keys="Mod+Z" icon={Undo2} disabled={!s.canUndo} onClick={() => chain().undo().run()} />
      <ToolButton label="Redo" keys="Mod+Shift+Z" icon={Redo2} disabled={!s.canRedo} onClick={() => chain().redo().run()} />
      <Separator orientation="vertical" className="mx-1 h-6" />
      <ToolButton label="Normal text" keys="Mod+Alt+0" icon={Pilcrow} active={s.paragraph} onClick={() => chain().setParagraph().run()} />
      <ToolButton label="Heading 1" keys="Mod+Alt+1" icon={Heading1} active={s.h1} onClick={() => chain().toggleHeading({ level: 1 }).run()} />
      <ToolButton label="Heading 2" keys="Mod+Alt+2" icon={Heading2} active={s.h2} onClick={() => chain().toggleHeading({ level: 2 }).run()} />
      <ToolButton label="Heading 3" keys="Mod+Alt+3" icon={Heading3} active={s.h3} onClick={() => chain().toggleHeading({ level: 3 }).run()} />
      <Separator orientation="vertical" className="mx-1 h-6" />
      <ToolButton label="Bold" keys="Mod+B" icon={Bold} active={s.bold} onClick={() => chain().toggleBold().run()} />
      <ToolButton label="Italic" keys="Mod+I" icon={Italic} active={s.italic} onClick={() => chain().toggleItalic().run()} />
      <ToolButton label="Underline" keys="Mod+U" icon={Underline} active={s.underline} onClick={() => chain().toggleUnderline().run()} />
      <Separator orientation="vertical" className="mx-1 h-6" />
      <ToolButton label="Bulleted list" keys="Mod+Shift+8" icon={List} active={s.bulletList} onClick={() => chain().toggleBulletList().run()} />
      <ToolButton label="Numbered list" keys="Mod+Shift+7" icon={ListOrdered} active={s.orderedList} onClick={() => chain().toggleOrderedList().run()} />
    </div>
  );
}
