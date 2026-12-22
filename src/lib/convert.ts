import type { JSONContent } from "@tiptap/react";

const hasText = (node: JSONContent) => Boolean(node.content?.length);

const isStruck = (node: JSONContent) =>
  hasText(node) &&
  node.content!.every(
    (part) =>
      part.type !== "text" || part.marks?.some((m) => m.type === "strike"),
  );

const unstrike = (node: JSONContent): JSONContent => ({
  ...node,
  content: node.content?.map((part) => ({
    ...part,
    marks: part.marks?.filter((mark) => mark.type !== "strike"),
  })),
});

const strike = (node: JSONContent): JSONContent => ({
  ...node,
  content: node.content?.map((part) =>
    part.type === "text"
      ? {
          ...part,
          marks: [
            ...(part.marks ?? []).filter((m) => m.type !== "strike"),
            { type: "strike" },
          ],
        }
      : part,
  ),
});

/** Every line becomes an item. Lines that are fully struck through come out ticked. */
export function toChecklist(content: JSONContent | null): JSONContent {
  const blocks: JSONContent[] = [];
  const addItem = (paragraph: JSONContent) => {
    const checked = isStruck(paragraph);
    const item = {
      type: "taskItem",
      attrs: { checked },
      content: [checked ? unstrike(paragraph) : paragraph],
    };
    const last = blocks.at(-1);
    if (last?.type === "taskList") last.content!.push(item);
    else blocks.push({ type: "taskList", content: [item] });
  };
  const visit = (node: JSONContent) => {
    if (node.type === "heading") blocks.push(node);
    else if (node.type === "taskList") {
      const last = blocks.at(-1);
      if (last?.type === "taskList")
        last.content!.push(...(node.content ?? []));
      else blocks.push({ ...node, content: [...(node.content ?? [])] });
    } else if (node.type === "paragraph" || node.type === "codeBlock") {
      if (hasText(node)) addItem({ type: "paragraph", content: node.content });
    } else node.content?.forEach(visit);
  };
  if (content) visit(content);
  if (!blocks.some((block) => block.type === "taskList"))
    addItem({ type: "paragraph" });
  return { type: "doc", content: blocks };
}

/** Every item becomes a line. Ticked items stay struck through, so nothing is lost. */
export function toPlain(content: JSONContent | null): JSONContent {
  const blocks: JSONContent[] = [];
  const visitItem = (item: JSONContent) =>
    item.content?.forEach((child) => {
      if (child.type === "taskList") child.content?.forEach(visitItem);
      else
        blocks.push(
          item.attrs?.checked && child.type === "paragraph"
            ? strike(child)
            : child,
        );
    });
  for (const block of content?.content ?? []) {
    if (block.type === "taskList") block.content?.forEach(visitItem);
    else blocks.push(block);
  }
  return {
    type: "doc",
    content: blocks.length > 0 ? blocks : [{ type: "paragraph" }],
  };
}
