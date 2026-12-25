import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fetchInTime, isTooSlow } from "./fetchInTime";

/** A connection that never answers, and only ends when it is aborted. */
const hanging = (_input: unknown, init: RequestInit) =>
  new Promise<Response>((_, reject) =>
    init.signal!.addEventListener("abort", () => reject(init.signal!.reason)),
  );

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("a connection that hangs is given up on", async () => {
  vi.stubGlobal("fetch", hanging);
  const result = fetchInTime("https://x.test").catch((error) => error);
  await vi.advanceTimersByTimeAsync(31_000);
  expect(isTooSlow(await result)).toBe(true);
});

test("an answer in time comes through, and other failures stay as they are", async () => {
  vi.stubGlobal("fetch", async () => new Response("ok"));
  expect(await (await fetchInTime("https://x.test")).text()).toBe("ok");
  vi.stubGlobal("fetch", async () => {
    throw new TypeError("Failed to fetch");
  });
  const error = await fetchInTime("https://x.test").catch((error) => error);
  expect(String(error)).toContain("Failed to fetch");
  expect(isTooSlow(error)).toBe(false);
});

test("the caller can still stop it", async () => {
  vi.stubGlobal("fetch", hanging);
  const caller = new AbortController();
  const result = fetchInTime("https://x.test", {
    signal: caller.signal,
  }).catch((error) => error);
  caller.abort(new Error("stopped"));
  expect(String(await result)).toContain("stopped");
});
