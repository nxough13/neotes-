import { readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { afterEach, expect, test, vi } from "vitest";
import { useAi, type Env } from "./index";

/** The real tables, in the same kind of database as D1. */
function fakeEnv(aiWorks: boolean, geminiKey?: string) {
  const sql = new DatabaseSync(":memory:");
  sql.exec(readFileSync("worker/schema.sql", "utf8"));
  const statement = (query: string, values: SQLInputValue[] = []) => ({
    bind: (...next: SQLInputValue[]) => statement(query, next),
    all: async () => ({ results: sql.prepare(query).all(...values) }),
    run: async () => sql.prepare(query).run(...values),
  });
  return {
    DB: { prepare: (query: string) => statement(query), batch: async () => {} },
    AI: {
      run: async () => {
        if (!aiWorks) throw new Error("4006: daily free allocation used up");
        return { response: "[1] I have a cat." };
      },
    },
    GEMINI_KEY: geminiKey,
  } as unknown as Env;
}

const geminiAnswer = (text: string) =>
  vi.fn(async () =>
    Response.json({ candidates: [{ content: { parts: [{ text }] } }] }),
  );

afterEach(() => vi.unstubAllGlobals());

test("the shared AI counts one use", async () => {
  const response = await useAi(fakeEnv(true), "me", {
    task: "grammar",
    lines: ["i has a cat"],
  });
  expect(await response.json()).toEqual({
    lines: ["I have a cat."],
    left: 9,
    by: "cloudflare",
  });
});

test("many uses at the same moment cannot pass the daily limit", async () => {
  const env = fakeEnv(true);
  const ask = vi.spyOn(env.AI, "run");
  const answers = await Promise.all(
    Array.from({ length: 30 }, () =>
      useAi(env, "me", { task: "grammar", lines: ["i has a cat"] }),
    ),
  );
  expect(answers.filter((one) => one.status === 200)).toHaveLength(10);
  expect(
    answers.filter((one) => one.headers.get("X-Neotes-Problem") === "limit"),
  ).toHaveLength(20);
  expect(ask).toHaveBeenCalledTimes(10);
  expect(await (await useAi(env, "me", { task: "left" })).json()).toMatchObject(
    { left: 0 },
  );
  // Someone else still has all of theirs.
  const other = await useAi(env, "you", { task: "grammar", lines: ["x"] });
  expect(await other.json()).toMatchObject({ left: 9 });
});

test("when the shared AI runs out, Gemini is asked about first, then used", async () => {
  const fetch = geminiAnswer("[1] I have a cat.");
  vi.stubGlobal("fetch", fetch);
  const env = fakeEnv(false, "owner-key");
  const asked = await useAi(env, "me", {
    task: "grammar",
    lines: ["i has a cat"],
  });
  expect(asked.status).toBe(503);
  expect(asked.headers.get("X-Neotes-Problem")).toBe("ask-gemini");
  expect(fetch).not.toHaveBeenCalled();
  const used = await useAi(env, "me", {
    task: "grammar",
    lines: ["i has a cat"],
    gemini: true,
  });
  expect(await used.json()).toEqual({
    lines: ["I have a cat."],
    left: 9,
    by: "gemini",
  });
});

test("without the owner's Gemini key, running out is just not available, and not counted", async () => {
  const env = fakeEnv(false);
  const response = await useAi(env, "me", {
    task: "grammar",
    lines: ["x"],
    gemini: true,
  });
  expect(response.headers.get("X-Neotes-Problem")).toBe("busy");
  expect(await (await useAi(env, "me", { task: "left" })).json()).toMatchObject(
    { left: 10 },
  );
});

test("an own key works without signing in and is not counted", async () => {
  const fetch = geminiAnswer("## Plan\n- a");
  vi.stubGlobal("fetch", fetch);
  const response = await useAi(fakeEnv(true), null, {
    task: "tidy",
    text: "plan a",
    own: { provider: "gemini", key: "their-key" },
  });
  expect(await response.json()).toEqual({ text: "## Plan\n- a", by: "own" });
  expect((fetch.mock.calls[0] as unknown[])[1]).toMatchObject({
    headers: { "x-goog-api-key": "their-key" },
  });
});

test("a turned-down own key says so", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("API key not valid", { status: 400 })),
  );
  const response = await useAi(fakeEnv(true), null, {
    task: "grammar",
    lines: ["x"],
    own: { provider: "gemini", key: "bad" },
  });
  expect(response.headers.get("X-Neotes-Problem")).toBe("key-rejected");
});

test("signed out without an own key is turned away", async () => {
  const response = await useAi(fakeEnv(true), null, {
    task: "grammar",
    lines: ["x"],
  });
  expect(response.status).toBe(401);
});
