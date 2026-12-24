import type { JSONContent } from "@tiptap/react";
import { linesOf } from "./captureTo";
import { db, type Note } from "./db";
import { countTasks, findTags, toText } from "./noteText";
import { noteTypes } from "./noteTypes";
import { findTasks } from "./planner";
import { classesOn, scheduleIn } from "./schedule";
import { examCountdown } from "./dates";
import { cardsOf } from "./study";
import { vaultAttrs } from "./vault";
import { websitesIn } from "./websites";
import { wordsIn } from "./words";

/**
 * A neote can be damaged, or made by a newer Neotes that has kinds this one does not know. Showing
 * one would break the whole window, so everything that shows neotes leaves those out. They stay
 * saved as they are, and sync does not touch them.
 */

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isText = (value: unknown) => typeof value === "string";
const isTexts = (value: unknown) => Array.isArray(value) && value.every(isText);

/** A piece of a page, with everything inside it. */
const isNode = (node: unknown): node is JSONContent =>
  isObject(node) &&
  isText(node.type) &&
  (node.text === undefined || isText(node.text)) &&
  (node.attrs == null || isObject(node.attrs)) &&
  (node.marks === undefined ||
    (Array.isArray(node.marks) &&
      node.marks.every((mark) => isObject(mark) && isText(mark.type)))) &&
  (node.content === undefined ||
    (Array.isArray(node.content) && node.content.every(isNode)));

function check(note: Note): boolean {
  if (!isObject(note) || !isText(note.id) || !isText(note.title)) return false;
  if (!Object.hasOwn(noteTypes, note.type)) return false;
  if (!Number.isFinite(note.createdAt) || !Number.isFinite(note.updatedAt))
    return false;
  if (!isTexts(note.tags)) return false;
  const { content } = note;
  if (content != null && !isNode(content)) return false;
  try {
    // Everything the lists, the planner and the alerts read from a neote.
    findTags(note.title, content);
    toText(content, "md");
    countTasks(content);
    linesOf(content);
    findTasks([note]);
    if (note.type !== "password") cardsOf(note);
    if (note.examDate) examCountdown(note.examDate);
    if (note.type === "schedule") {
      scheduleIn(content);
      // Every day of a week, so every class is read once.
      for (let day = 5; day < 12; day++)
        classesOn([note], `2026-01-${String(day).padStart(2, "0")}`);
    }
    return (
      websitesIn(content).every(
        (one) => isText(one.url) && isText(one.title) && isTexts(one.tags),
      ) &&
      wordsIn(content).every(
        (one) => isText(one.term) && isText(one.meaning) && isTexts(one.tags),
      ) &&
      (note.type !== "password" || isTexts(vaultAttrs(content).brands))
    );
  } catch {
    return false;
  }
}

/** What was found before, so a neote is only checked again after it changes. */
const checked = new Map<string, { updatedAt: number; ok: boolean }>();

export function isReadable(note: Note): boolean {
  const known = checked.get(note.id);
  if (known && known.updatedAt === note.updatedAt) return known.ok;
  const ok = check(note);
  if (!ok) console.warn("A neote cannot be shown", note.id, note.type);
  checked.set(note.id, { updatedAt: note.updatedAt, ok });
  return ok;
}

/** Every neote that can be shown. */
export const readableNotes = async () =>
  (await db.notes.toArray()).filter(isReadable);

/** A neote from a file, with small gaps filled in. Null when it still cannot be shown. */
export function repaired(note: unknown): Note | null {
  if (!isObject(note)) return null;
  const whole = {
    ...note,
    title: isText(note.title) ? note.title : "",
    content: note.content ?? null,
    color: note.color ?? null,
    pinned: Boolean(note.pinned),
    tags: isTexts(note.tags) ? note.tags : [],
    updatedAt: Number.isFinite(note.updatedAt)
      ? note.updatedAt
      : note.createdAt,
    deletedAt: Number.isFinite(note.deletedAt) ? note.deletedAt : null,
  } as Note;
  return check(whole) ? whole : null;
}
