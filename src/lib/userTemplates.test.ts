import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import { createNote, db, isLive, updateNote } from "./db";
import { saveAsTemplate, startFrom, templatable } from "./userTemplates";

test("a template starts unticked, with no times, and the neote stays as it is", async () => {
  const content = {
    type: "doc",
    content: [
      {
        type: "taskList",
        content: [
          {
            type: "taskItem",
            attrs: {
              checked: true,
              due: "2026-12-23T09:00",
              remind: 0,
              repeat: "daily",
            },
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "Plan the week" }],
              },
            ],
          },
        ],
      },
    ],
  };
  const id = await createNote("todo");
  await updateNote(id, { title: "Weekly plan", content });
  const note = (await db.notes.get(id))!;
  const templateId = await saveAsTemplate(note);
  const template = (await db.notes.get(templateId))!;
  expect(template).toMatchObject({
    template: true,
    title: "Weekly plan",
    type: "todo",
  });
  expect(isLive(template)).toBe(false);
  expect(templatable(template)).toBe(false);
  const item = startFrom(template).content!.content![0].content![0];
  expect(item.attrs).toMatchObject({
    checked: false,
    due: null,
    remind: null,
    repeat: null,
  });
  expect((await db.notes.get(id))!.content).toEqual(content);
  expect(templatable({ ...note, type: "password" })).toBe(false);
});
