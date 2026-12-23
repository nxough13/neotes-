import { isTauri } from "@tauri-apps/api/core";
import type { JSONContent } from "@tiptap/react";
import type { Node as PmNode } from "@tiptap/pm/model";
import { useSyncExternalStore } from "react";
import { signInToken } from "./cloud";

/** Fix grammar and Tidy up run on the phone app's server (worker/ai.ts). */
const SERVER = isTauri() ? "https://neotes.neotes.workers.dev" : "";
const ON_KEY = "neotes-ai";
export const AI_PER_DAY = 10;
/** About 1,000 words, as on the server. */
export const AI_LONGEST = 8000;

/** A person's own AI key. It stays in this device's storage: never synced, never in backups. */
export type OwnKey =
  | { provider: "gemini"; key: string }
  | { provider: "cloudflare"; key: string; account: string };
const OWN_KEY = "neotes-ai-own-key";
/** The UTC day the person said yes to Gemini as the backup. */
const GEMINI_OK_KEY = "neotes-ai-gemini-ok";

const readOwn = (): OwnKey | null => {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(OWN_KEY) ?? "null");
  } catch {
    return null;
  }
};

type Store = { on: boolean; left: number | null; own: OwnKey | null };
let store: Store = {
  on: globalThis.localStorage?.getItem(ON_KEY) === "on",
  left: null,
  own: readOwn(),
};
const listeners = new Set<() => void>();
const set = (changes: Partial<Store>) => {
  store = { ...store, ...changes };
  listeners.forEach((listener) => listener());
};

export const useAi = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => store,
  );

export function setAiOn(on: boolean) {
  localStorage.setItem(ON_KEY, on ? "on" : "off");
  set({ on });
}

export function setOwnKey(own: OwnKey | null) {
  if (own) localStorage.setItem(OWN_KEY, JSON.stringify(own));
  else localStorage.removeItem(OWN_KEY);
  set({ own });
}

/** When the day's uses start again: midnight UTC, in the person's own time. */
export function resetTime(now = new Date()) {
  const next = new Date(now);
  next.setUTCHours(24, 0, 0, 0);
  return next.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

const today = () => new Date().toISOString().slice(0, 10);
export const geminiOkToday = () =>
  localStorage.getItem(GEMINI_OK_KEY) === today();
export const allowGeminiToday = () =>
  localStorage.setItem(GEMINI_OK_KEY, today());

/** Something to tell the person; it did not use up one of the day's uses unless it says so. */
export class AiProblem extends Error {}
/** The shared AI ran out for today, and Gemini could step in if the person says yes. */
export class AskForGemini extends Error {}

const NOT_USED = "This did not use up a use.";

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const own = body.task === "left" ? null : store.own;
  const token = signInToken();
  if (!token && !own)
    throw new AiProblem(
      "Sign in under Settings, Sync, to use AI help, or add your own key under AI help.",
    );
  let response: Response;
  try {
    response = await fetch(`${SERVER}/api/ai`, {
      method: "POST",
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(
        own ? { ...body, own } : { ...body, gemini: geminiOkToday() },
      ),
    });
  } catch {
    throw new AiProblem(
      `No connection. AI help needs the internet. ${NOT_USED}`,
    );
  }
  const problem = response.headers.get("X-Neotes-Problem");
  if (problem === "ask-gemini") throw new AskForGemini();
  if (problem === "key-rejected")
    throw new AiProblem(
      "Your own key was not accepted. Check it in Settings, AI help.",
    );
  if (problem === "key-limit")
    throw new AiProblem(
      "Your own key's limit is used up for now. Try again later, or remove it in Settings to use the shared AI.",
    );
  if (response.status === 429) {
    set({ left: 0 });
    throw new AiProblem(
      `You used all ${AI_PER_DAY} AI uses for today. They start again at ${resetTime()}.`,
    );
  }
  if (response.status === 401)
    throw new AiProblem("Sign in again under Settings, Sync, to use AI help.");
  if (response.status === 413)
    throw new AiProblem(
      "That is too long for one use. Highlight a part, about 1,000 words at most.",
    );
  if (!response.ok)
    throw new AiProblem(
      `The AI is not available right now. Try again later. ${own ? "" : NOT_USED}`.trim(),
    );
  const answer = (await response.json()) as T & { left?: number };
  if (typeof answer.left === "number") set({ left: answer.left });
  return answer;
}

/** How many uses are left today, for Settings and the AI sheet. */
export async function refreshLeft() {
  if (!signInToken()) return;
  try {
    await call<{ left: number }>({ task: "left" });
  } catch {
    // Shown again when AI is used.
  }
}

export const fixGrammar = (lines: string[]) =>
  call<{ lines: string[] }>({ task: "grammar", lines }).then((a) => a.lines);

export const tidyUp = (text: string) =>
  call<{ text: string }>({ task: "tidy", text }).then((a) => a.text);

/** A run of plain text in one line of the page, from `from` to `to`. */
export type Segment = { from: number; to: number; text: string };

/**
 * The text lines of the page (or the part between `from` and `to`), each a segment. Lines with
 * pictures, line breaks or other things in them are left out, so nothing but text is changed.
 */
export function segmentsOf(doc: PmNode, from?: number, to?: number) {
  const segments: Segment[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    if (node.type.spec.code) return false;
    let onlyText = true;
    node.forEach((child) => {
      if (!child.isText) onlyText = false;
    });
    if (!onlyText) return false;
    const start = pos + 1;
    const end = start + node.content.size;
    const a = Math.max(start, from ?? start);
    const b = Math.min(end, to ?? end);
    if (a < b) {
      const text = doc.textBetween(a, b);
      if (text.trim()) segments.push({ from: a, to: b, text });
    }
    return false;
  });
  return segments;
}

export type Part = { kind: "same" | "gone" | "new"; text: string };

/** What changed between two versions of a line, word by word. */
export function diffWords(before: string, after: string): Part[] {
  const a = before.split(/(\s+)/).filter(Boolean);
  const b = after.split(/(\s+)/).filter(Boolean);
  // Longest common run, from the end, so the walk below goes forward.
  const lcs = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      lcs[i][j] =
        a[i] === b[j]
          ? lcs[i + 1][j + 1] + 1
          : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const parts: Part[] = [];
  const add = (kind: Part["kind"], text: string) => {
    const last = parts[parts.length - 1];
    if (last?.kind === kind) last.text += text;
    else parts.push({ kind, text });
  };
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      add("same", a[i]);
      i++;
      j++;
    } else if (
      i < a.length &&
      (j === b.length || lcs[i + 1][j] >= lcs[i][j + 1])
    ) {
      // What goes comes before what replaces it.
      add("gone", a[i++]);
    } else add("new", b[j++]);
  }
  return parts;
}

/**
 * The edits that turn a segment into its fixed text, as places in the page, last first. Only the
 * changed words are replaced, so bold, highlights and links on the rest stay.
 */
export function editsFor(segment: Segment, fixed: string) {
  const edits: { from: number; to: number; text: string }[] = [];
  let at = segment.from;
  let pending: { from: number; to: number; text: string } | null = null;
  for (const part of diffWords(segment.text, fixed)) {
    if (part.kind === "same") {
      if (pending) edits.push(pending);
      pending = null;
      at += part.text.length;
      continue;
    }
    pending ??= { from: at, to: at, text: "" };
    if (part.kind === "gone") {
      at += part.text.length;
      pending.to = at;
    } else pending.text += part.text;
  }
  if (pending) edits.push(pending);
  return edits.reverse();
}

const inline = (text: string): JSONContent[] =>
  text
    .split(/(\*\*[^*]+\*\*)/)
    .filter(Boolean)
    .map((piece) =>
      /^\*\*[^*]+\*\*$/.test(piece)
        ? { type: "text", text: piece.slice(2, -2), marks: [{ type: "bold" }] }
        : { type: "text", text: piece.replace(/\*\*|__|`/g, "") },
    )
    .filter((node) => node.text);

const paragraph = (text: string): JSONContent => {
  const content = inline(text);
  return content.length
    ? { type: "paragraph", content }
    : { type: "paragraph" };
};

/** Tidy up's Markdown as a page: headings, bullet and numbered lists, to-dos and paragraphs. */
export function pageFromMarkdown(markdown: string): JSONContent {
  const blocks: JSONContent[] = [];
  const listOf = (type: string) => {
    const last = blocks[blocks.length - 1];
    if (last?.type === type) return last;
    const list: JSONContent = { type, content: [] };
    blocks.push(list);
    return list;
  };
  let gap = false;
  for (const raw of markdown.split("\n")) {
    const line = raw.trim();
    if (!line) {
      gap = true;
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    const task = /^[-*+]\s+\[( |x|X)\]\s*(.*)$/.exec(line);
    const bullet = /^[-*+]\s+(.*)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.*)$/.exec(line);
    if (gap && !heading) {
      // A blank line ends a list.
      const last = blocks[blocks.length - 1];
      if (last && last.type !== "paragraph" && last.type !== "heading")
        blocks.push({ type: "paragraph" });
    }
    gap = false;
    if (heading)
      blocks.push({
        type: "heading",
        attrs: { level: heading[1].length >= 3 ? 3 : 2 },
        content: inline(heading[2].replace(/\*\*/g, "")),
      });
    else if (task)
      listOf("taskList").content!.push({
        type: "taskItem",
        attrs: { checked: task[1] !== " " },
        content: [paragraph(task[2])],
      });
    else if (bullet)
      listOf("bulletList").content!.push({
        type: "listItem",
        content: [paragraph(bullet[1])],
      });
    else if (numbered)
      listOf("orderedList").content!.push({
        type: "listItem",
        content: [paragraph(numbered[1])],
      });
    else blocks.push(paragraph(line));
  }
  // Empty separators between blocks are not needed.
  const content = blocks.filter(
    (block) => block.type !== "paragraph" || block.content,
  );
  return {
    type: "doc",
    content: content.length ? content : [{ type: "paragraph" }],
  };
}

/** A flashcard the AI found: the term and meaning as written in the given lines. */
export type FoundCard = {
  termLine: number;
  term: string;
  meaningLine: number;
  meaning: string;
};

export const makeCards = (lines: string[]) =>
  call<{ cards: FoundCard[] }>({ task: "cards", lines }).then((a) => a.cards);

/** For each line, the index of the place it fits, -1 when no neote fits, or null for no suggestion. */
export const sortCaptures = (lines: string[], places: string[]) =>
  call<{ picks: (number | null)[] }>({ task: "sort", lines, places }).then(
    (a) => a.picks,
  );
