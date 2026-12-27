import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import worker from "../../public/push-sw.js?raw";
import { dropKey, holdKey, lockAlert, newAccountKey, newKeyId } from "./lock";

/** Runs the phone's real service worker part, and returns what it would show. */
async function shown(alert: object) {
  const handlers: Record<string, (event: unknown) => void> = {};
  const shownNow: { title: string; body: string }[] = [];
  const self = {
    addEventListener: (name: string, run: (event: unknown) => void) =>
      (handlers[name] = run),
    registration: {
      showNotification: async (title: string, options: { body: string }) =>
        shownNow.push({ title, body: options.body }),
    },
  };
  new Function("self", worker)(self);
  let done: Promise<unknown> = Promise.resolve();
  handlers.push({
    data: { json: () => alert },
    waitUntil: (work: Promise<unknown>) => (done = work),
  });
  await done;
  return shownNow[0];
}

const held = { userId: "ann", keyId: newKeyId(), key: newAccountKey() };

test("a readable reminder shows as it came", async () => {
  expect(await shown({ title: "Math quiz", body: "At 3:00 PM" })).toEqual({
    title: "Math quiz",
    body: "At 3:00 PM",
  });
});

test("a locked reminder shows its real text on a device holding the key", async () => {
  await holdKey(held);
  const title = await lockAlert(held, {
    title: "Math quiz",
    body: "At 3:00 PM",
  });
  expect(await shown({ title, body: "" })).toEqual({
    title: "Math quiz",
    body: "At 3:00 PM",
  });
});

test("without the key it only says there is a reminder", async () => {
  const title = await lockAlert(held, {
    title: "Math quiz",
    body: "At 3:00 PM",
  });
  await dropKey("ann");
  expect(await shown({ title, body: "" })).toEqual({
    title: "You have a reminder",
    body: "Open Neotes to see it.",
  });
  // Cut short by an older server.
  await holdKey(held);
  expect((await shown({ title: title.slice(0, title.length - 10), body: "" })).title).toBe(
    "You have a reminder",
  );
});
