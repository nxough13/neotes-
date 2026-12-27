/**
 * The phone app's server part, on Cloudflare next to the app's files. It keeps the phones that
 * want notifications and the reminders and class alerts coming up, and sends each one on time
 * with Web Push, so the phone shows it even when Neotes is closed.
 *
 * What is kept here: each alert's time and its text (the to-do or class, and the neote's name),
 * and each phone's push address. Nothing else from the neotes.
 */
import { pushRequest } from "./webpush";
import {
  AI_LONGEST,
  AI_PER_DAY,
  aiDay,
  gemini,
  jobOf,
  jobSize,
  runJob,
  KeyProblem,
  ownCloudflare,
  sharedCloudflare,
  type AiRun,
  type Job,
} from "./ai";

type D1Result<T> = { results: T[] };
type D1Statement = {
  bind(...values: unknown[]): D1Statement;
  all<T>(): Promise<D1Result<T>>;
  run(): Promise<unknown>;
};
type D1 = {
  prepare(query: string): D1Statement;
  batch(statements: D1Statement[]): Promise<unknown>;
};
export type Env = {
  DB: D1;
  ASSETS: { fetch(request: Request): Promise<Response> };
  VAPID_PRIVATE: string;
  SUPABASE_URL: string;
  SUPABASE_KEY: string;
  AI: { run: AiRun };
  /** The owner's Gemini key, the backup when the shared Cloudflare AI runs out. Not set yet is fine. */
  GEMINI_KEY?: string;
};

/** An alert as the app sends it: `key` stays the same for the same reminder at the same time. */
type Alert = { key: string; at: number; title: string; body: string };
type Subscription = { endpoint: string; p256dh: string; auth: string };

const ORIGINS = [
  "https://neotes.neotes.workers.dev",
  "http://tauri.localhost",
  "tauri://localhost",
  "http://localhost:1420",
];
const MOST_ALERTS = 500;
/** Phones one person can get alerts on. Turning on one more forgets the oldest. */
const MOST_PHONES = 10;
/** Cloudflare's free plan allows 50 requests each time the worker runs. */
const MOST_SENDS = 45;
/** Alerts are a minute late at most; ones far past their time (the server was down) are dropped. */
const LATE_MS = 15 * 60_000;

const cors = (request: Request) => {
  const origin = request.headers.get("Origin") ?? "";
  return ORIGINS.includes(origin)
    ? {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "POST, PUT, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type",
        "Access-Control-Expose-Headers": "X-Neotes-Problem",
        "Access-Control-Max-Age": "86400",
        Vary: "Origin",
      }
    : {};
};

/** The signed-in person, checked with Supabase, which made the sign-in token. */
async function personOf(request: Request, env: Env): Promise<string | null> {
  const token = request.headers.get("Authorization");
  if (!token?.startsWith("Bearer ")) return null;
  const response = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { Authorization: token, apikey: env.SUPABASE_KEY },
  });
  if (!response.ok) return null;
  const user = (await response.json()) as { id?: string };
  return typeof user.id === "string" ? user.id : null;
}

/** Asks Supabase, with the person's own sign-in, whether they are in its admins table. */
async function isAdmin(request: Request, env: Env): Promise<boolean> {
  const token = request.headers.get("Authorization");
  if (!token?.startsWith("Bearer ")) return false;
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/is_admin`, {
    method: "POST",
    headers: {
      Authorization: token,
      apikey: env.SUPABASE_KEY,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  return response.ok && (await response.json()) === true;
}

/** 'active', 'deactivated' or 'removed', from Supabase with the person's own sign-in. */
async function accountStatus(request: Request, env: Env): Promise<string> {
  const response = await fetch(
    `${env.SUPABASE_URL}/rest/v1/rpc/account_status`,
    {
      method: "POST",
      headers: {
        Authorization: request.headers.get("Authorization") ?? "",
        apikey: env.SUPABASE_KEY,
        "Content-Type": "application/json",
      },
      body: "{}",
    },
  );
  // Before account-status.sql is run there is no such function, and a Supabase outage should not
  // stop everyone: both count as active.
  if (response.status === 404 || response.status >= 500) return "active";
  if (!response.ok) return "unknown";
  return String(await response.json());
}

/** The admin page's part here: AI uses today, and forgetting a removed account. */
async function admin(
  request: Request,
  env: Env,
  path: string,
  input: Record<string, unknown>,
) {
  if (!(await isAdmin(request, env)))
    return new Response("Not allowed", { status: 403 });
  if (path === "/api/admin/ai") {
    const { results } = await env.DB.prepare(
      "SELECT user_id, count FROM ai_uses WHERE day = ?",
    )
      .bind(aiDay(Date.now()))
      .all<{ user_id: string; count: number }>();
    const counts = Object.fromEntries(
      results.map((row) => [row.user_id, row.count]),
    );
    return Response.json({ counts, perDay: AI_PER_DAY });
  }
  if (path === "/api/admin/forget") {
    const person = text(input.user, 100);
    if (!person) return new Response("Bad request", { status: 400 });
    await env.DB.batch(
      ["subscriptions", "alerts", "ai_uses"].map((table) =>
        env.DB.prepare(`DELETE FROM ${table} WHERE user_id = ?`).bind(person),
      ),
    );
    return new Response(null, { status: 204 });
  }
  return new Response("Not found", { status: 404 });
}

const text = (value: unknown, longest: number) =>
  typeof value === "string" ? value.slice(0, longest) : "";

async function api(request: Request, env: Env, path: string) {
  const input = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!input) return new Response("Bad request", { status: 400 });
  // With their own key, people need not sign in.
  if (path === "/api/ai" && request.method === "POST") {
    // A sign-in token stays valid for up to an hour after the admin deactivates or removes the
    // account, so the shared AI asks Supabase each time. With their own key, nobody is counted.
    const person = await personOf(request, env);
    const allowed = person && (await accountStatus(request, env)) === "active";
    return useAi(env, allowed ? person : null, input);
  }

  if (path.startsWith("/api/admin/") && request.method === "POST")
    return admin(request, env, path, input);

  const person = await personOf(request, env);
  if (!person) return new Response("Sign in first", { status: 401 });

  if (path === "/api/subscribe" && request.method === "POST") {
    const keys = (input.keys ?? {}) as Record<string, unknown>;
    const endpoint = text(input.endpoint, 1000);
    if (!endpoint.startsWith("https://") || !keys.p256dh || !keys.auth)
      return new Response("Bad subscription", { status: 400 });
    await env.DB.prepare(
      "INSERT INTO subscriptions (endpoint, user_id, p256dh, auth, created) VALUES (?, ?, ?, ?, ?) " +
        "ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created = excluded.created",
    )
      .bind(
        endpoint,
        person,
        text(keys.p256dh, 200),
        text(keys.auth, 100),
        Date.now(),
      )
      .run();
    await env.DB.prepare(
      "DELETE FROM subscriptions WHERE user_id = ?1 AND endpoint NOT IN " +
        "(SELECT endpoint FROM subscriptions WHERE user_id = ?1 ORDER BY created DESC, rowid DESC LIMIT ?2)",
    )
      .bind(person, MOST_PHONES)
      .run();
    return new Response(null, { status: 204 });
  }

  if (path === "/api/unsubscribe" && request.method === "POST") {
    await env.DB.prepare(
      "DELETE FROM subscriptions WHERE endpoint = ? AND user_id = ?",
    )
      .bind(text(input.endpoint, 1000), person)
      .run();
    return new Response(null, { status: 204 });
  }

  if (path === "/api/alerts" && request.method === "PUT") {
    const alerts = (Array.isArray(input.alerts) ? input.alerts : [])
      .slice(0, MOST_ALERTS)
      .filter(
        (one): one is Alert =>
          typeof one?.key === "string" && Number.isFinite(one?.at),
      );
    // The whole list of alerts still to come replaces the old one. Sent ones stay sent.
    await env.DB.batch([
      // A Private Account's reminders come locked; then the readable ones already sent go too.
      env.DB.prepare(
        input.locked === true
          ? "DELETE FROM alerts WHERE user_id = ?"
          : "DELETE FROM alerts WHERE user_id = ? AND sent = 0",
      ).bind(person),
      ...alerts.map((one) =>
        env.DB.prepare(
          "INSERT OR IGNORE INTO alerts (user_id, key, at, title, body, sent) VALUES (?, ?, ?, ?, ?, 0)",
        ).bind(
          person,
          text(one.key, 300),
          Math.round(one.at),
          // A locked one is longer, and cutting it would make it unreadable.
          one.title?.startsWith?.("enc1:")
            ? text(one.title, 2000)
            : text(one.title, 200),
          text(one.body, 300),
        ),
      ),
    ]);
    return new Response(null, { status: 204 });
  }
  return new Response("Not found", { status: 404 });
}

const usesToday = async (env: Env, person: string, day: string) =>
  (
    await env.DB.prepare(
      "SELECT count FROM ai_uses WHERE user_id = ? AND day = ?",
    )
      .bind(person, day)
      .all<{ count: number }>()
  ).results[0]?.count ?? 0;

/** A problem the app explains to the person. */
const problem = (status: number, name: string, text: string) =>
  new Response(text, { status, headers: { "X-Neotes-Problem": name } });

/** Google keeps "latest" pointing at its current free Flash-Lite model. */
const GEMINI_MODEL = "gemini-flash-lite-latest";

/**
 * One use of Fix grammar or Tidy up, or with task "left" just the uses left today. With the
 * person's own key nothing is counted, and the key is only passed on to its AI, never kept.
 */
export async function useAi(
  env: Env,
  person: string | null,
  input: Record<string, unknown>,
) {
  const job = jobOf(input);
  if (input.task !== "left") {
    if (!job) return new Response("Bad request", { status: 400 });
    const size = jobSize(job);
    if (size === 0) return new Response("Bad request", { status: 400 });
    if (size > AI_LONGEST) return problem(413, "too-long", "Too long");
  }

  const own = (input.own ?? null) as Record<string, unknown> | null;
  if (own && job) {
    const key = text(own.key, 300).trim();
    const account = text(own.account, 100).trim();
    const ask =
      own.provider === "gemini" && key
        ? gemini(key, GEMINI_MODEL)
        : own.provider === "cloudflare" && key && account
          ? ownCloudflare(account, key)
          : null;
    if (!ask) return problem(400, "key-rejected", "Key missing");
    try {
      return Response.json({ ...(await runJob(ask, job)), by: "own" });
    } catch (error) {
      if (error instanceof KeyProblem)
        return problem(
          error.problem === "key-limit" ? 429 : 403,
          error.problem,
          "Key problem",
        );
      console.error(error);
      return problem(503, "busy", "The AI is not available right now");
    }
  }

  if (!person) return problem(401, "sign-in", "Sign in first");
  const day = aiDay(Date.now());
  if (input.task === "left") {
    const left = Math.max(0, AI_PER_DAY - (await usesToday(env, person, day)));
    return Response.json({ left, backup: Boolean(env.GEMINI_KEY) });
  }
  // Counted before the AI is asked, so many requests at once cannot all slip under the limit.
  const used = await countUse(env, person, day);
  if (used === null) return problem(429, "limit", "No AI uses left today");
  try {
    const response = await askShared(env, job!, input.gemini === true);
    if (response instanceof Response) {
      await giveBack(env, person, day);
      return response;
    }
    return Response.json({
      ...response.answer,
      left: AI_PER_DAY - used,
      by: response.by,
    });
  } catch (error) {
    await giveBack(env, person, day);
    throw error;
  }
}

/** Takes one of today's uses, in one step. Null when there are none left. */
const countUse = async (env: Env, person: string, day: string) =>
  (
    await env.DB.prepare(
      "INSERT INTO ai_uses (user_id, day, count) VALUES (?1, ?2, 1) " +
        "ON CONFLICT (user_id, day) DO UPDATE SET count = count + 1 WHERE count < ?3 " +
        "RETURNING count",
    )
      .bind(person, day, AI_PER_DAY)
      .all<{ count: number }>()
  ).results[0]?.count ?? null;

/** For when no answer came: errors, and the shared allowance running out, are not counted. */
const giveBack = (env: Env, person: string, day: string) =>
  env.DB.prepare(
    "UPDATE ai_uses SET count = count - 1 WHERE user_id = ?1 AND day = ?2 AND count > 0",
  )
    .bind(person, day)
    .run();

/** The shared AI, then the owner's Gemini if the person agreed. A Response is a problem to tell. */
async function askShared(env: Env, job: Job, mayUseGemini: boolean) {
  let answer: Awaited<ReturnType<typeof runJob>>;
  let by = "cloudflare";
  try {
    answer = await runJob(sharedCloudflare(env.AI.run.bind(env.AI)), job);
  } catch (error) {
    console.error(error);
    if (!env.GEMINI_KEY)
      return problem(503, "busy", "The AI is not available right now");
    // Google's free Gemini may use the text, so the person says yes first.
    if (!mayUseGemini)
      return problem(503, "ask-gemini", "The shared AI is used up for today");
    try {
      answer = await runJob(gemini(env.GEMINI_KEY, GEMINI_MODEL), job);
      by = "gemini";
    } catch (error) {
      console.error(error);
      return problem(503, "busy", "The AI is not available right now");
    }
  }
  return { answer, by };
}

/** Sends what is due, once a minute. What does not fit this time goes out in the next minutes. */
async function sendDue(env: Env) {
  const now = Date.now();
  // Everyone's first alert comes before anyone's second, so one person with very many alerts
  // cannot hold up the rest. Only people with a phone to send to.
  const { results: due } = await env.DB.prepare(
    "SELECT id, user_id, key, title, body FROM (SELECT rowid AS id, user_id, key, title, body, at, " +
      "ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY at) AS turn FROM alerts " +
      "WHERE sent = 0 AND at <= ? AND at > ? AND user_id IN (SELECT user_id FROM subscriptions)) " +
      "ORDER BY turn, at LIMIT 40",
  )
    .bind(now, now - LATE_MS)
    .all<{
      id: number;
      user_id: string;
      key: string;
      title: string;
      body: string;
    }>();
  if (due.length) await send(env, due);
  // Old alerts are of no use.
  await env.DB.prepare("DELETE FROM alerts WHERE at < ?")
    .bind(now - 2 * 86_400_000)
    .run();
}

async function send(
  env: Env,
  due: {
    id: number;
    user_id: string;
    key: string;
    title: string;
    body: string;
  }[],
) {
  const people = [...new Set(due.map((alert) => alert.user_id))];
  const marks = (list: unknown[]) => list.map(() => "?").join(", ");
  const { results: phones } = await env.DB.prepare(
    `SELECT user_id, endpoint, p256dh, auth FROM subscriptions WHERE user_id IN (${marks(people)})`,
  )
    .bind(...people)
    .all<Subscription & { user_id: string }>();
  const sending: (() => Promise<string | null>)[] = [];
  const ids: number[] = [];
  for (const alert of due) {
    const mine = phones.filter((phone) => phone.user_id === alert.user_id);
    if (sending.length + mine.length > MOST_SENDS && ids.length) break;
    ids.push(alert.id);
    for (const phone of mine.slice(0, MOST_PHONES))
      sending.push(() => sendOne(env, phone, alert));
  }
  // Marked first, so a failure never sends the same alert twice.
  await env.DB.prepare(
    `UPDATE alerts SET sent = 1 WHERE rowid IN (${marks(ids)})`,
  )
    .bind(...ids)
    .run();
  const gone = new Set<string>();
  for (const one of sending) {
    const endpoint = await one();
    if (endpoint) gone.add(endpoint);
  }
  if (gone.size)
    await env.DB.prepare(
      `DELETE FROM subscriptions WHERE endpoint IN (${marks([...gone])})`,
    )
      .bind(...gone)
      .run();
}

/** Returns the phone's address when it no longer takes alerts. */
async function sendOne(
  env: Env,
  phone: Subscription,
  alert: { key: string; title: string; body: string },
) {
  try {
    const { url, init } = await pushRequest(
      phone,
      { title: alert.title, body: alert.body, tag: alert.key },
      JSON.parse(env.VAPID_PRIVATE),
      "https://neotes.neotes.workers.dev",
    );
    const response = await fetch(url, init);
    // The phone turned notifications off, or Neotes was removed from it.
    return response.status === 404 || response.status === 410
      ? phone.endpoint
      : null;
  } catch (error) {
    console.error("Could not send", error);
    return null;
  }
}

export default {
  async fetch(request: Request, env: Env) {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    if (request.method === "OPTIONS")
      return new Response(null, { status: 204, headers: cors(request) });
    const response = await api(request, env, pathname).catch((error) => {
      console.error(error);
      return new Response("Something went wrong", { status: 500 });
    });
    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(cors(request)))
      headers.set(name, value);
    return new Response(response.body, { status: response.status, headers });
  },
  async scheduled(_event: unknown, env: Env) {
    await sendDue(env);
  },
};
