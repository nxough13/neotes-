import type { JSONContent } from "@tiptap/react";
import { saveNow } from "./autosave";
import { parseDue } from "./dates";
import { createNote, db, updateNote, type Note } from "./db";
import { inlineText } from "./noteText";

export const DEFAULT_MINUTES = 60;

/** A checklist item, wherever it is written. */
export type Task = {
  note: Note;
  /** Where it is in the neote: the place in `content` at every level. */
  path: number[];
  text: string;
  checked: boolean;
  /** Null when nothing is planned yet. */
  day: string | null;
  /** Minutes from midnight. Null means some time that day. */
  start: number | null;
  minutes: number;
};

export type TaskPlan = { checked?: boolean; due?: string | null; minutes?: number };

/** Everything planned, plus open to-dos that have no day yet. */
export function findTasks(notes: Note[]): Task[] {
  return notes.flatMap((note) => {
    // The other version of a clash would show everything twice.
    if (note.deletedAt || note.conflictOf) return [];
    const tasks: Task[] = [];
    const visit = (node: JSONContent, path: number[]) => {
      if (node.type === "taskItem") {
        const { due, checked, minutes } = node.attrs ?? {};
        const text = node.content?.[0] ? inlineText(node.content[0]).trim() : "";
        if (text && (due || (note.type === "todo" && !checked))) {
          tasks.push({
            note,
            path,
            text,
            checked: Boolean(checked),
            ...(due ? parseDue(due) : { day: null, start: null }),
            minutes: minutes ?? DEFAULT_MINUTES,
          });
        }
      }
      node.content?.forEach((child, index) => visit(child, [...path, index]));
    };
    if (note.content) visit(note.content, []);
    return tasks;
  });
}

/** Timed ones first, by time. */
export const byTime = (a: Task, b: Task) => (a.start ?? 1440) - (b.start ?? 1440);

export const taskKey = (task: Task) => `${task.note.id}/${task.path.join(".")}`;

/** Changes a to-do inside its neote. Does nothing if the neote was changed in between. */
export async function editTask(task: Task, plan: TaskPlan) {
  await saveNow();
  await db.transaction("rw", db.notes, db.noteVersions, async () => {
    const note = await db.notes.get(task.note.id);
    if (!note?.content) return;
    const content = structuredClone(note.content);
    let list: JSONContent = content;
    for (const index of task.path.slice(0, -1)) list = list.content?.[index] ?? {};
    const item = list.content?.[task.path.at(-1)!];
    if (item?.type !== "taskItem" || inlineText(item.content?.[0] ?? {}).trim() !== task.text) return;
    item.attrs = { ...item.attrs, ...plan };
    if ("checked" in plan && (note.type === "todo" || note.type === "grocery")) {
      // Ticked items go last, as they do on the page.
      list.content!.sort((a, b) => Number(a.attrs?.checked ?? false) - Number(b.attrs?.checked ?? false));
    }
    await updateNote(note.id, { content });
  });
}

const PLANNER_TITLE = "Planner";

/** To-dos made in the planner go in a to-do neote called Planner. */
export async function addTask(text: string, due: string, minutes: number) {
  await saveNow();
  const item: JSONContent = {
    type: "taskItem",
    attrs: { checked: false, due, minutes },
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  };
  const home = await db.notes
    .where("type")
    .equals("todo")
    .filter((note) => !note.deletedAt && !note.conflictOf && note.title === PLANNER_TITLE)
    .first();
  const id = home?.id ?? (await createNote("todo", { title: PLANNER_TITLE }));
  const blocks = home?.content?.content ?? [];
  const at = blocks.findIndex((block) => block.type === "taskList");
  const list = at < 0 ? { type: "taskList", content: [] } : blocks[at];
  const longer = { ...list, content: [item, ...(list.content ?? [])] };
  await updateNote(id, {
    content: {
      type: "doc",
      content: at < 0 ? [...blocks, longer] : blocks.map((block, index) => (index === at ? longer : block)),
    },
  });
}

export type Placed<T> = { item: T; lane: number; lanes: number };

/** Puts things that overlap next to each other. `lanes` is how many share that stretch. */
export function layOut<T>(items: T[], range: (item: T) => [from: number, to: number]): Placed<T>[] {
  const placed: Placed<T>[] = [];
  let group: Placed<T>[] = [];
  let ends: number[] = [];
  const close = () => {
    group.forEach((entry) => (entry.lanes = ends.length));
    placed.push(...group);
    group = [];
    ends = [];
  };
  for (const item of [...items].sort((a, b) => range(a)[0] - range(b)[0])) {
    const [from, to] = range(item);
    if (ends.every((end) => end <= from)) close();
    const free = ends.findIndex((end) => end <= from);
    const lane = free < 0 ? ends.length : free;
    ends[lane] = to;
    group.push({ item, lane, lanes: 1 });
  }
  close();
  return placed;
}
