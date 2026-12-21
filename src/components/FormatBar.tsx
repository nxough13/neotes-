import { useEditorState, type Editor } from "@tiptap/react";
import {
  Bold,
  Heading,
  Highlighter,
  Italic,
  List,
  ListChecks,
  Strikethrough,
  Underline,
} from "lucide-react";
import { IconButton } from "./IconButton";

export function FormatBar({ editor }: { editor: Editor }) {
  const on = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor.isActive("bold"),
      italic: editor.isActive("italic"),
      underline: editor.isActive("underline"),
      strike: editor.isActive("strike"),
      heading: editor.isActive("heading"),
      bullets: editor.isActive("bulletList"),
      checklist: editor.isActive("taskList"),
      highlight: editor.isActive("highlight"),
    }),
  });
  const edit = () => editor.chain().focus();

  return (
    <div role="toolbar" aria-label="Formatting" className="flex flex-wrap gap-1.5 pb-3">
      <IconButton icon={Bold} label="Bold (Ctrl+B)" pressed={on.bold} onClick={() => edit().toggleBold().run()} />
      <IconButton icon={Italic} label="Italic (Ctrl+I)" pressed={on.italic} onClick={() => edit().toggleItalic().run()} />
      <IconButton
        icon={Underline}
        label="Underline (Ctrl+U)"
        pressed={on.underline}
        onClick={() => edit().toggleUnderline().run()}
      />
      <IconButton icon={Strikethrough} label="Strikethrough" pressed={on.strike} onClick={() => edit().toggleStrike().run()} />
      <IconButton
        icon={Heading}
        label="Heading"
        pressed={on.heading}
        onClick={() => edit().toggleHeading({ level: 2 }).run()}
      />
      <IconButton icon={List} label="Bullet list" pressed={on.bullets} onClick={() => edit().toggleBulletList().run()} />
      <IconButton icon={ListChecks} label="Checklist" pressed={on.checklist} onClick={() => edit().toggleTaskList().run()} />
      <IconButton icon={Highlighter} label="Highlight" pressed={on.highlight} onClick={() => edit().toggleHighlight().run()} />
    </div>
  );
}
