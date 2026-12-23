import { expect, test, vi } from "vitest";
vi.mock("./cloud", () => ({ signInToken: () => null }));
import { getSchema } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { editsFor, pageFromMarkdown, segmentsOf } from "./ai";

const schema = getSchema([StarterKit, TaskList, TaskItem]);
const text = (doc: Node) => doc.textBetween(0, doc.content.size, "\n");
const editorWith = (content: object) => {
  let state = EditorState.create({ doc: Node.fromJSON(schema, content) });
  return {
    get state() {
      return state;
    },
    view: {
      dispatch: (tr: ReturnType<EditorState["tr"]["insertText"]>) =>
        (state = state.apply(tr)),
    },
    getText: () => text(state.doc),
    getJSON: () => state.doc.toJSON(),
    destroy: () => {},
  };
};

test("only the changed words are replaced, and bold on the rest stays", () => {
  const editor = editorWith({
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "i goes to the " },
          { type: "text", text: "libary", marks: [{ type: "bold" }] },
          { type: "text", text: " today" },
        ],
      },
      { type: "paragraph" },
      { type: "paragraph", content: [{ type: "text", text: "bumile ako" }] },
    ],
  });
  const segments = segmentsOf(editor.state.doc);
  expect(segments.map((s) => s.text)).toEqual([
    "i goes to the libary today",
    "bumile ako",
  ]);
  const fixed = ["I went to the library today.", "Bumili ako."];
  const tr = editor.state.tr;
  segments
    .flatMap((segment, index) => editsFor(segment, fixed[index]))
    .sort((a, b) => b.from - a.from)
    .forEach((edit) => tr.insertText(edit.text, edit.from, edit.to));
  editor.view.dispatch(tr);
  expect(editor.getText()).toBe("I went to the library today.\n\nBumili ako.");
  const first = editor.getJSON().content![0].content as {
    text?: string;
    marks?: { type: string }[];
  }[];
  expect(
    first.find((n) => (n as { text?: string }).text?.includes("library"))
      ?.marks?.[0].type,
  ).toBe("bold");
  editor.destroy();
});

test("a highlighted part only sends that part", () => {
  const editor = editorWith({
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "keep this. fix tis one" }],
      },
    ],
  });
  expect(segmentsOf(editor.state.doc, 12, 23).map((s) => s.text)).toEqual([
    "fix tis one",
  ]);
  editor.destroy();
});

test("Tidy up's Markdown becomes headings, lists and to-dos", () => {
  const page = pageFromMarkdown(
    "## Meeting\n- Bring **laptop**\n\n## To do\n- [ ] Pay Meralco\n1. first",
  );
  expect(page.content!.map((b) => b.type)).toEqual([
    "heading",
    "bulletList",
    "heading",
    "taskList",
    "orderedList",
  ]);
  expect(page.content![1].content![0].content![0].content![1]).toEqual({
    type: "text",
    text: "laptop",
    marks: [{ type: "bold" }],
  });
  const editor = editorWith(page);
  expect(editor.getText()).toContain("Pay Meralco");
  editor.destroy();
});
