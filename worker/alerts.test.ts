import { readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { afterEach, expect, test, vi } from "vitest";
import worker, { type Env } from "./index";
import { base64url } from "./webpush";

/** The real tables, with Supabase and the phones' push services played by `fetch`. */
async function start() {
  const sql = new DatabaseSync(":memory:");
  sql.exec(readFileSync("worker/schema.sql", "utf8"));
  let queries = 0;
  const statement = (query: string, values: SQLInputValue[] = []) => ({
    bind: (...next: SQLInputValue[]) => statement(query, next),
    all: async () => {
      queries++;
      return { results: sql.prepare(query).all(...values) };
    },
    run: async () => {
      queries++;
      return sql.prepare(query).run(...values);
    },
  });
  const pair = (name: string, use: KeyUsage[]) =>
    crypto.subtle.generateKey({ name, namedCurve: "P-256" }, true, use);
  const signing = (await pair("ECDSA", ["sign"])) as CryptoKeyPair;
  const phone = (await pair("ECDH", ["deriveBits"])) as CryptoKeyPair;
  const p256dh = base64url(
    new Uint8Array(
      (await crypto.subtle.exportKey("raw", phone.publicKey)) as ArrayBuffer,
    ),
  );
  const env = {
    DB: {
      prepare: (query: string) => statement(query),
      batch: async (list: { run(): Promise<unknown> }[]) => {
        for (const one of list) await one.run();
      },
    },
    SUPABASE_URL: "https://supabase.test",
    VAPID_PRIVATE: JSON.stringify(
      await crypto.subtle.exportKey("jwk", signing.privateKey),
    ),
  } as unknown as Env;
  const sent: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (!url.startsWith("https://supabase.test")) {
      sent.push(url);
      return new Response(null, { status: url.includes("gone") ? 410 : 201 });
    }
    const token = (init.headers as Record<string, string>).Authorization;
    return Response.json({ id: token.replace("Bearer ", "") });
  });
  const call = (who: string, method: string, path: string, body: object) =>
    worker.fetch(
      new Request(`https://neotes.test/api/${path}`, {
        method,
        headers: { Authorization: `Bearer ${who}` },
        body: JSON.stringify(body),
      }),
      env,
    );
  return {
    sql,
    sent,
    phone: (who: string, endpoint: string) =>
      call(who, "POST", "subscribe", {
        endpoint,
        keys: { p256dh, auth: base64url(new Uint8Array(16)) },
      }),
    alerts: (who: string, count: number, at: number) =>
      call(who, "PUT", "alerts", {
        alerts: Array.from({ length: count }, (_, index) => ({
          key: `${index}`,
          at,
          title: "t",
          body: "b",
        })),
      }),
    minute: async () => {
      queries = 0;
      sent.length = 0;
      await worker.scheduled({}, env);
      return queries;
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

test("a person keeps their 10 newest phones", async () => {
  const { sql, phone } = await start();
  for (let index = 0; index < 13; index++)
    await phone("ann", `https://push.test/${index}`);
  await phone("bob", "https://push.test/bob");
  const left = sql
    .prepare("SELECT endpoint FROM subscriptions WHERE user_id = 'ann'")
    .all()
    .map((row) => row.endpoint);
  expect(left).toHaveLength(10);
  expect(left).toContain("https://push.test/12");
  expect(left).not.toContain("https://push.test/2");
});

test("one person with very many alerts does not hold up the rest", async () => {
  const { sent, phone, alerts, minute } = await start();
  for (let index = 0; index < 10; index++)
    await phone("ann", `https://push.test/ann${index}`);
  await phone("bob", "https://push.test/bob");
  await alerts("ann", 500, Date.now() - 60_000);
  await alerts("bob", 1, Date.now() - 1000);
  // Has no phone, so takes nobody's place.
  await alerts("cat", 500, Date.now() - 120_000);
  // Cloudflare's free plan stops a run after 50 of either.
  expect(await minute()).toBeLessThan(10);
  expect(sent).toContain("https://push.test/bob");
  expect(sent.length).toBeLessThanOrEqual(45);
});

test("each alert is sent once, to every phone, in a later minute if it did not fit", async () => {
  const { sent, phone, alerts, minute } = await start();
  await phone("ann", "https://push.test/a");
  await phone("ann", "https://push.test/b");
  await alerts("ann", 30, Date.now() - 1000);
  await minute();
  expect(sent).toHaveLength(44);
  await minute();
  expect(sent).toHaveLength(16);
  await minute();
  expect(sent).toHaveLength(0);
});

test("a phone that is gone is forgotten", async () => {
  const { sql, phone, alerts, minute } = await start();
  await phone("ann", "https://push.test/gone");
  await phone("ann", "https://push.test/here");
  await alerts("ann", 1, Date.now() - 1000);
  await minute();
  expect(sql.prepare("SELECT endpoint FROM subscriptions").all()).toEqual([
    { endpoint: "https://push.test/here" },
  ]);
});
