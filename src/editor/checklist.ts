import { Extension, type Editor } from "@tiptap/react";
import { TaskItem, type TaskItemOptions } from "@tiptap/extension-list";
import type { Node as DocNode } from "@tiptap/pm/model";
import { TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import type { NodeView } from "@tiptap/pm/view";
import { dueText } from "../lib/dates";

const GRIP =
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="2"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="9" cy="18" r="2"/><circle cx="15" cy="18" r="2"/></svg>';

/** Long enough to see the tick before the item moves to Done. */
const DONE_DELAY_MS = 350;

let dragging = false;

const BELL =
  '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';
const CLOCK =
  '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';

/**
 * Tiptap's checklist item, plus a quantity (for groceries), a time for the planner, and a grip to
 * drag it by. `onPlan` runs when someone wants to pick a time for the item at that position.
 */
export const ChecklistItem = TaskItem.extend<TaskItemOptions & { onPlan: (pos: number) => void }>({
  addOptions() {
    return { ...this.parent!(), onPlan: () => {} };
  },

  addAttributes() {
    return {
      ...this.parent?.(),
      quantity: {
        default: null,
        keepOnSplit: false,
        parseHTML: (element: HTMLElement) => element.getAttribute("data-quantity"),
        renderHTML: (attributes: { quantity?: string | null }) =>
          attributes.quantity ? { "data-quantity": attributes.quantity } : {},
      },
      /** When it is planned. See parseDue in lib/dates.ts. */
      due: {
        default: null,
        keepOnSplit: false,
        parseHTML: (element: HTMLElement) => element.getAttribute("data-due"),
        renderHTML: (attributes: { due?: string | null }) =>
          attributes.due ? { "data-due": attributes.due } : {},
      },
      minutes: {
        default: null,
        keepOnSplit: false,
        parseHTML: (element: HTMLElement) => Number(element.getAttribute("data-minutes")) || null,
        renderHTML: (attributes: { minutes?: number | null }) =>
          attributes.minutes ? { "data-minutes": attributes.minutes } : {},
      },
      /** Minutes before `due` to remind. Null is no reminder. */
      remind: {
        default: null,
        keepOnSplit: false,
        parseHTML: (element: HTMLElement) => {
          const value = element.getAttribute("data-remind");
          return value === null ? null : Number(value);
        },
        renderHTML: (attributes: { remind?: number | null }) =>
          attributes.remind === null || attributes.remind === undefined ? {} : { "data-remind": attributes.remind },
      },
      /** daily, weekdays, weekly or monthly. */
      repeat: {
        default: null,
        keepOnSplit: false,
        parseHTML: (element: HTMLElement) => element.getAttribute("data-repeat"),
        renderHTML: (attributes: { repeat?: string | null }) =>
          attributes.repeat ? { "data-repeat": attributes.repeat } : {},
      },
      /** A snoozed reminder goes off again at this time. */
      snooze: {
        default: null,
        keepOnSplit: false,
        parseHTML: (element: HTMLElement) => element.getAttribute("data-snooze"),
        renderHTML: (attributes: { snooze?: string | null }) =>
          attributes.snooze ? { "data-snooze": attributes.snooze } : {},
      },
    };
  },

  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      "Alt-ArrowUp": () => moveCurrentItem(this.editor, -1),
      "Alt-ArrowDown": () => moveCurrentItem(this.editor, 1),
    };
  },

  addNodeView() {
    const createItem = this.parent?.();
    if (!createItem) return null;
    return (props) => {
      const view = createItem(props) as NodeView & { dom: HTMLElement; contentDOM: HTMLElement };
      const { editor } = props;
      const getPos = props.getPos as () => number | undefined;

      const quantity = document.createElement("input");
      quantity.type = "text";
      quantity.className = "quantity";
      quantity.placeholder = "Qty";
      quantity.setAttribute("aria-label", "Quantity");
      quantity.value = props.node.attrs.quantity ?? "";
      quantity.addEventListener("input", () => {
        const pos = getPos();
        if (pos === undefined) return;
        editor.view.dispatch(
          editor.state.tr.setNodeAttribute(pos, "quantity", quantity.value || null),
        );
      });
      quantity.addEventListener("keydown", (event) => {
        if (event.key === "Enter") editor.commands.focus();
      });

      const grip = document.createElement("span");
      grip.className = "grip";
      grip.contentEditable = "false";
      grip.title = "Drag to reorder (Alt+Up or Alt+Down)";
      grip.innerHTML = GRIP;
      grip.addEventListener("pointerdown", (event) => startDrag(editor, getPos(), event));

      const plan = document.createElement("button");
      plan.type = "button";
      plan.className = "plan";
      plan.contentEditable = "false";
      const showPlan = ({ due, remind, repeat }: { due?: string | null; remind?: number | null; repeat?: string | null }) => {
        const reminds = Boolean(due) && remind !== null && remind !== undefined;
        plan.innerHTML = reminds ? BELL : CLOCK;
        plan.append(due ? dueText(due) : "");
        if (due && repeat) plan.append(" ↻");
        plan.classList.toggle("planned", Boolean(due));
        plan.title = due ? "Change the time or reminder" : "Plan a time or reminder";
        plan.setAttribute(
          "aria-label",
          due
            ? `Planned: ${dueText(due)}${reminds ? ", with a reminder" : ""}${repeat ? ", repeats" : ""}`
            : "Plan a time or reminder",
        );
      };
      showPlan(props.node.attrs);
      plan.addEventListener("click", () => {
        const pos = getPos();
        if (pos !== undefined) this.options.onPlan(pos);
      });

      view.dom.append(quantity, plan, grip);

      const isExtra = (target: EventTarget | null) =>
        target instanceof Node && (quantity.contains(target) || plan.contains(target) || grip.contains(target));

      return {
        ...view,
        update(node, decorations, innerDecorations) {
          if (!view.update?.(node, decorations, innerDecorations)) return false;
          const next = node.attrs.quantity ?? "";
          if (quantity.value !== next) quantity.value = next;
          showPlan(node.attrs);
          return true;
        },
        // The editor must not treat typing in the quantity box as typing in the note.
        stopEvent: (event) => isExtra(event.target),
        ignoreMutation: (mutation) =>
          isExtra(mutation.target) ||
          (mutation.type !== "selection" && !view.contentDOM.contains(mutation.target)),
      };
    };
  },
});

/** Moves ticked items below the others in their own list, shortly after they are ticked. */
export const DoneLast = Extension.create<object, { timer?: ReturnType<typeof setTimeout> }>({
  name: "doneLast",
  addStorage: () => ({ timer: undefined }),
  onUpdate() {
    const settle = () => {
      if (this.editor.isDestroyed) return;
      if (dragging || this.editor.view.composing) {
        this.storage.timer = setTimeout(settle, DONE_DELAY_MS);
        return;
      }
      const tr = doneLast(this.editor.state);
      if (tr) dispatchSliding(this.editor, tr);
    };
    clearTimeout(this.storage.timer);
    this.storage.timer = setTimeout(settle, DONE_DELAY_MS);
  },
  onDestroy() {
    clearTimeout(this.storage.timer);
  },
});

/** Null when every list already has its ticked items last. */
export function doneLast(state: EditorState): Transaction | null {
  const tr = state.tr;
  for (;;) {
    let unsorted: { pos: number; items: DocNode[] } | undefined;
    tr.doc.descendants((node, pos) => {
      if (unsorted) return false;
      if (node.type.name !== "taskList") return true;
      const items = [...node.children];
      const sorted = [
        ...items.filter((item) => !item.attrs.checked),
        ...items.filter((item) => item.attrs.checked),
      ];
      if (sorted.some((item, index) => item !== items[index])) unsorted = { pos, items: sorted };
      return true;
    });
    if (!unsorted) return tr.docChanged ? tr : null;
    reorder(tr, unsorted.pos, unsorted.items);
  }
}

export function moveItem(state: EditorState, listPos: number, from: number, to: number) {
  const items = [...state.doc.nodeAt(listPos)!.children];
  items.splice(to, 0, ...items.splice(from, 1));
  return reorder(state.tr, listPos, items);
}

export function uncheckAll(editor: Editor) {
  const tr = editor.state.tr;
  tr.doc.descendants((node, pos) => {
    if (node.type.name === "taskItem" && node.attrs.checked) {
      tr.setNodeAttribute(pos, "checked", false);
    }
  });
  editor.view.dispatch(tr);
}

/** Puts the same items in a new order, keeping the cursor in the item it was in. */
function reorder(tr: Transaction, listPos: number, items: DocNode[]) {
  const list = tr.doc.nodeAt(listPos)!;
  const start = listPos + 1;
  const { selection } = tr;

  const starts = (order: readonly DocNode[]) => {
    const map = new Map<DocNode, number>();
    let pos = start;
    for (const item of order) {
      map.set(item, pos);
      pos += item.nodeSize;
    }
    return map;
  };
  const before = starts(list.children);
  const after = starts(items);
  const follow = (pos: number) => {
    for (const [item, itemStart] of before) {
      if (pos >= itemStart && pos < itemStart + item.nodeSize) {
        return after.get(item)! + pos - itemStart;
      }
    }
    return pos;
  };

  tr.replaceWith(start, start + list.content.size, items);
  if (selection instanceof TextSelection) {
    tr.setSelection(
      TextSelection.between(
        tr.doc.resolve(follow(selection.anchor)),
        tr.doc.resolve(follow(selection.head)),
      ),
    );
  }
  return tr;
}

/** Applies a reorder, and slides the items from their old places to their new ones. */
function dispatchSliding(editor: Editor, tr: Transaction) {
  const { view } = editor;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return view.dispatch(tr);

  const rowAt = (pos: number) => view.nodeDOM(pos) as HTMLElement | null;
  const tops = new Map<DocNode, number>();
  view.state.doc.descendants((node, pos) => {
    const row = node.type.name === "taskItem" && rowAt(pos);
    if (row) tops.set(node, row.getBoundingClientRect().top);
  });

  view.dispatch(tr);

  view.state.doc.descendants((node, pos) => {
    const top = tops.get(node);
    const row = top !== undefined && rowAt(pos);
    if (!row) return true;
    const distance = top - row.getBoundingClientRect().top;
    if (!distance) return true;
    row.animate([{ transform: `translateY(${distance}px)` }, { transform: "none" }], {
      duration: 220,
      easing: "ease-out",
    });
    // Its sub-tasks move along with it.
    return false;
  });
}

function moveCurrentItem(editor: Editor, step: -1 | 1): boolean {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name !== "taskItem") continue;
    const index = $from.index(depth - 1);
    const to = index + step;
    if (to >= 0 && to < $from.node(depth - 1).childCount) {
      const tr = moveItem(editor.state, $from.before(depth - 1), index, to);
      dispatchSliding(editor, tr.scrollIntoView());
    }
    return true;
  }
  return false;
}

function startDrag(editor: Editor, itemPos: number | undefined, event: PointerEvent) {
  if (itemPos === undefined || event.button !== 0) return;
  event.preventDefault();
  const listPos = editor.state.doc.resolve(itemPos).before();
  const item = editor.state.doc.nodeAt(itemPos)!;
  dragging = true;
  document.documentElement.classList.add("dragging");

  const move = (event: PointerEvent) => {
    const list = editor.state.doc.nodeAt(listPos);
    const from = list?.children.indexOf(item) ?? -1;
    const rows = editor.view.nodeDOM(listPos);
    if (from < 0 || !(rows instanceof HTMLElement)) return stop();
    const to = [...rows.children].filter((row, index) => {
      const box = row.getBoundingClientRect();
      return index !== from && box.top + box.height / 2 < event.clientY;
    }).length;
    if (to !== from) editor.view.dispatch(moveItem(editor.state, listPos, from, to));
  };
  const stop = () => {
    dragging = false;
    document.documentElement.classList.remove("dragging");
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", stop);
    window.removeEventListener("pointercancel", stop);
    window.removeEventListener("blur", stop);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", stop);
  window.addEventListener("pointercancel", stop);
  window.addEventListener("blur", stop);
}
