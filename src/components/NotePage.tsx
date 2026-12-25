import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { CaseSensitive, Check, Copy, Sparkles } from "lucide-react";
import { toText } from "../lib/noteText";
import type { Node as PmNode } from "@tiptap/pm/model";
import { useAi } from "../lib/ai";
import { AiSheet } from "./AiSheet";
import { AnimatePresence, motion } from "motion/react";
import { extensionsFor } from "../editor/extensions";
import { hasUnsaved, saveNow, saveSoon } from "../lib/autosave";
import { toChecklist, toPlain } from "../lib/convert";
import { isUntouched, snapshot, updateNote } from "../lib/db";
import { hasDraft, pageOf, takeDraft } from "../lib/draft";
import { inlineText } from "../lib/noteText";
import { same } from "../lib/same";
import { FindBar } from "./FindBar";
import { FormatBar } from "./FormatBar";
import { IconButton } from "./IconButton";
import { PageFrame, type PageProps } from "./PageFrame";
import { PlanSheet, type Reminding } from "./PlanSheet";
import { Study, type StudyMode } from "./Study";
import { cardsOf } from "../lib/study";
import { TitleInput } from "./TitleInput";
import { TypeBar } from "./TypeBar";
import { miniFor, useMiniGuide } from "../lib/guide";

const emptyPage = { type: "doc", content: [{ type: "paragraph" }] };

/**
 * Give it a key with the note's id and type. While someone types, the editor is the newest copy;
 * changes from another device, the planner or the history are taken in between.
 */
export function NotePage(props: PageProps) {
  useMiniGuide("neote", miniFor(props.note.type));
  const { note } = props;
  const [showFormat, setShowFormat] = useState(false);
  /** How often Ctrl+F was pressed since the find bar opened. 0 is closed. */
  const [finding, setFinding] = useState(0);
  /** The place of the checklist item that is getting a time. */
  const [planning, setPlanning] = useState<number | null>(null);
  const [studying, setStudying] = useState<StudyMode | null>(null);
  const [asking, setAsking] = useState(false);
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  /** The page right after AI changes went in, while Undo is offered. */
  const [aiDoc, setAiDoc] = useState<PmNode | null>(null);
  const ai = useAi();
  const titleInput = useRef<HTMLInputElement>(null);
  const editor = useEditor({
    extensions: extensionsFor(
      note.type,
      () => titleInput.current?.focus(),
      setPlanning,
    ),
    content: note.content,
    editorProps: { attributes: { "aria-label": "Neote text" } },
    onUpdate: ({ editor }) => saveSoon(note.id, { content: editor.getJSON() }),
  });

  // Typing started on the empty notebook page goes on here, in the same moment that page goes away.
  useLayoutEffect(() => {
    const text = takeDraft(note.id);
    if (text === null) return;
    editor.commands.setContent(pageOf(text), { emitUpdate: false });
    // Also when nothing was added since the neote was made, or closing it would throw it away.
    saveSoon(note.id, { content: editor.getJSON() });
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    editor.view.focus();
  }, [editor, note.id]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "f"
      ) {
        event.preventDefault();
        setFinding((count) => count + 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (hasUnsaved(note.id)) return;
    const content = note.content ?? emptyPage;
    if (same(content, editor.getJSON())) return;
    const { from } = editor.state.selection;
    editor.commands.setContent(content, { emitUpdate: false });
    editor.commands.setTextSelection(
      Math.min(from, editor.state.doc.content.size),
    );
  }, [editor, note.id, note.content]);

  // Undo is offered until the page changes again.
  useEffect(() => {
    if (!aiDoc) return;
    const check = () => {
      if (!editor.state.doc.eq(aiDoc)) setAiDoc(null);
    };
    editor.on("transaction", check);
    const timer = setTimeout(() => setAiDoc(null), 30_000);
    return () => {
      editor.off("transaction", check);
      clearTimeout(timer);
    };
  }, [editor, aiDoc]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  /** The title and the whole page as plain text, with lists and checkboxes kept readable. */
  const copyAll = async () => {
    const body = toText(editor.getJSON(), "txt");
    const text = [titleInput.current?.value ?? note.title, body]
      .filter((part) => part.trim())
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied("yes");
    } catch {
      // Older webviews: copy through a hidden text box.
      const box = document.createElement("textarea");
      box.value = text;
      box.setAttribute("readonly", "");
      box.style.position = "fixed";
      box.style.opacity = "0";
      document.body.append(box);
      box.select();
      const done = document.execCommand("copy");
      box.remove();
      setCopied(done ? "yes" : "no");
    }
  };

  const convert = async () => {
    await saveNow();
    await snapshot(note.id);
    const content = editor.getJSON();
    await updateNote(
      note.id,
      note.type === "todo"
        ? { type: "note", content: toPlain(content) }
        : { type: "todo", content: toChecklist(content) },
    );
  };

  /** From the title into the first empty line, past any template heading. */
  const startWriting = () => {
    let target: number | undefined;
    editor.state.doc.descendants((node, pos) => {
      if (
        target === undefined &&
        node.type.name === "paragraph" &&
        node.content.size === 0
      ) {
        target = pos + 1;
      }
    });
    editor.commands.setTextSelection(target ?? 1);
    // Tiptap's own focus command waits a frame, and fast typing would land in the title.
    editor.view.focus();
  };

  const plan = (
    due: string | null,
    minutes: number,
    _text: string,
    extra: Reminding,
  ) => {
    const tr = editor.state.tr;
    tr.setNodeAttribute(planning!, "due", due);
    tr.setNodeAttribute(planning!, "minutes", due && minutes);
    tr.setNodeAttribute(planning!, "remind", due ? extra.remind : null);
    tr.setNodeAttribute(planning!, "repeat", due ? extra.repeat : null);
    tr.setNodeAttribute(planning!, "snooze", null);
    editor.view.dispatch(tr);
    setPlanning(null);
  };
  const planned = planning === null ? null : editor.state.doc.nodeAt(planning);

  return (
    <PageFrame
      {...props}
      onConvert={() => void convert()}
      buttons={
        <>
          {ai.on && (
            <IconButton
              icon={Sparkles}
              label="AI help"
              pressed={asking}
              onClick={() => setAsking(true)}
            />
          )}
          <IconButton
            icon={copied === "yes" ? Check : Copy}
            label={
              copied === "yes"
                ? "Copied"
                : copied === "no"
                  ? "Could not copy"
                  : "Copy the whole neote"
            }
            onClick={() => void copyAll()}
          />
          <span role="status" className="sr-only">
            {copied === "yes"
              ? "Copied"
              : copied === "no"
                ? "Could not copy"
                : ""}
          </span>
          <IconButton
            icon={CaseSensitive}
            label={showFormat ? "Hide formatting" : "Show formatting"}
            pressed={showFormat}
            onClick={() => setShowFormat(!showFormat)}
          />
        </>
      }
      tools={
        <>
          {finding > 0 && (
            <FindBar
              editor={editor}
              focusCount={finding}
              onClose={() => setFinding(0)}
            />
          )}
          {aiDoc && (
            <div
              role="status"
              className="mx-3 mb-2 flex items-center gap-2 rounded-button border-2 border-ink bg-paper p-2 text-sm"
            >
              <span className="mr-auto">The AI's changes are in.</span>
              <button
                type="button"
                onClick={() => {
                  editor.commands.undo();
                  setAiDoc(null);
                }}
                className="rounded-button border-2 border-ink bg-surface px-3 py-1 font-bold"
              >
                Undo
              </button>
            </div>
          )}
          <TypeBar note={note} editor={editor} onStudy={setStudying} />
          <AnimatePresence initial={false}>
            {showFormat && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="overflow-hidden"
              >
                <FormatBar editor={editor} />
              </motion.div>
            )}
          </AnimatePresence>
        </>
      }
      sheet={
        asking ? (
          <AiSheet
            key="ai"
            note={note}
            editor={editor}
            onClose={() => setAsking(false)}
            onApplied={() => setAiDoc(editor.state.doc)}
          />
        ) : studying ? (
          <Study
            key="study"
            note={note}
            mode={studying}
            cards={cardsOf({ ...note, content: editor.getJSON() })}
            onMode={setStudying}
            onClose={() => setStudying(null)}
          />
        ) : (
          planned && (
            <PlanSheet
              key="plan"
              text={inlineText(planned.firstChild?.toJSON() ?? {})}
              due={planned.attrs.due}
              minutes={planned.attrs.minutes}
              remind={planned.attrs.remind}
              repeat={planned.attrs.repeat}
              onSave={plan}
              onClose={() => setPlanning(null)}
            />
          )
        )
      }
    >
      <div className="ruled-paper flex min-h-full flex-col pt-8 pr-5 pb-8 pl-14">
        <TitleInput
          ref={titleInput}
          note={note}
          autoFocus={isUntouched(note) && !hasDraft(note.id)}
          onNext={startWriting}
        />
        <EditorContent
          editor={editor}
          data-type={note.type}
          className="note-body flex flex-1 flex-col"
        />
      </div>
    </PageFrame>
  );
}
