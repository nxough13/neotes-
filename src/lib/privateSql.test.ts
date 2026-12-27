import { PGlite } from "@electric-sql/pglite";
import schema from "../../supabase/schema.sql?raw";
import limits from "../../supabase/limits.sql?raw";
import admin from "../../supabase/admin.sql?raw";
import accountStatus from "../../supabase/account-status.sql?raw";
import privateAccounts from "../../supabase/private-accounts.sql?raw";
import { beforeAll, beforeEach, expect, test } from "vitest";

/** Runs every real SQL file, in order, in a small Postgres with stand-ins for Supabase's parts. */
const pg = new PGlite();
const ann = "00000000-0000-4000-8000-00000000000a";
const ben = "00000000-0000-4000-8000-00000000000b";
const id1 = "00000000-0000-4000-8000-000000000001";
const id2 = "00000000-0000-4000-8000-000000000002";
const phone = "00000000-0000-4000-8000-0000000000f1";
const laptop = "00000000-0000-4000-8000-0000000000f2";

beforeAll(async () => {
  await pg.exec(`
    create role anon; create role authenticated;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb,
      created_at timestamptz default now(), last_sign_in_at timestamptz, banned_until timestamptz);
    create table auth.sessions (user_id uuid);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable
      as $$ select coalesce(nullif(current_setting('test.jwt', true), ''), '{}')::jsonb $$;
    create publication supabase_realtime;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    insert into auth.users (id, email) values ('${ann}', 'ann@example.com'), ('${ben}', 'ben@example.com');
  `);
  for (const file of [schema, limits, admin, accountStatus, privateAccounts])
    await pg.exec(file);
  // Running it again is fine.
  await pg.exec(privateAccounts);
}, 60_000);

/** `codeAgo`: seconds since the person last typed an email code. */
const as = async (user: string, codeAgo = 30) => {
  const jwt = JSON.stringify({
    amr: [
      { method: "otp", timestamp: Math.floor(Date.now() / 1000) - codeAgo },
    ],
  });
  await pg.exec(
    `reset role; set test.uid = '${user}'; set test.jwt = '${jwt}'; set role authenticated`,
  );
};
const call = async <T = unknown>(sql: string, params: unknown[] = []) =>
  (await pg.query<Record<string, T>>(sql, params)).rows[0];
const save = async (id: string, note: object | null, base: number) =>
  call("select * from save_note($1, $2, $3)", [id, note, base]) as Promise<{
    saved: boolean;
    rev: number;
  }>;
const lock = async () =>
  (await call(
    "select kind, key_id, wrapped_key, sealed_kind from account_locks",
  )) ?? null;
const sealed = (keyId: string) => ({ enc: 1, keyId, iv: "iv", data: "secret" });

beforeEach(async () => {
  await pg.exec(
    "reset role; delete from notes; delete from account_locks; delete from devices; delete from device_requests",
  );
});

test("an account that never chose works as before, and takes no locked neotes", async () => {
  await as(ann);
  expect(await save(id1, { title: "Bio finals" }, 0)).toMatchObject({
    saved: true,
    rev: 1,
  });
  await expect(save(id2, sealed("k1"), 0)).rejects.toThrow(
    "must not be encrypted",
  );
  await pg.exec("select choose_open()");
  expect(await lock()).toMatchObject({ kind: "open" });
  await expect(save(id2, sealed("k1"), 0)).rejects.toThrow(
    "must not be encrypted",
  );
});

test("switching to Private needs a recent email code, then locks every neote before it finishes", async () => {
  await as(ann, 3600);
  await save(id1, { title: "Bio finals" }, 0);
  await expect(
    pg.exec("select start_private('k1', 'wrapped', 'seal')"),
  ).rejects.toThrow("email code");
  await as(ann);
  await pg.exec("select start_private('k1', 'wrapped', 'seal')");
  expect(await lock()).toMatchObject({
    kind: "to_private",
    key_id: "k1",
    wrapped_key: "wrapped",
  });
  // Readable neotes are still taken while switching, so nothing is lost halfway.
  await save(id2, { title: "Class week" }, 0);
  expect(await call("select finish_switch('done')")).toEqual({
    finish_switch: "to_private",
  });
  await save(id1, sealed("k1"), 1);
  await expect(save(id2, sealed("old"), 2)).rejects.toThrow("old key");
  await save(id2, sealed("k1"), 2);
  expect(await call("select finish_switch('done')")).toEqual({
    finish_switch: "private",
  });
  expect(await lock()).toMatchObject({ kind: "private", sealed_kind: "done" });
});

test("a Private Account refuses readable neotes, as an older Neotes would send them", async () => {
  await as(ann);
  await pg.exec(
    "select start_private('k1', 'wrapped', 'seal'); select finish_switch('done')",
  );
  await expect(save(id1, { title: "Readable" }, 0)).rejects.toThrow(
    "must be encrypted",
  );
  await expect(save(id1, sealed("k0"), 0)).rejects.toThrow("must be encrypted");
  expect(await save(id1, sealed("k1"), 0)).toMatchObject({ saved: true });
  // Deleting for good still works.
  expect(await save(id1, null, 1)).toMatchObject({ saved: true });
});

test("switching back to Open keeps the key until every neote is readable again", async () => {
  await as(ann);
  await pg.exec(
    "select start_private('k1', 'wrapped', 'seal'); select finish_switch('done')",
  );
  await save(id1, sealed("k1"), 0);
  await pg.exec(`select add_device('${phone}', 'Android phone')`);
  await as(ann, 3600);
  await expect(pg.exec("select start_open('open seal')")).rejects.toThrow(
    "email code",
  );
  await as(ann);
  await pg.exec("select start_open('to open seal')");
  expect(await lock()).toMatchObject({
    kind: "to_open",
    key_id: "k1",
    wrapped_key: null,
  });
  expect(await call("select finish_switch('open seal')")).toEqual({
    finish_switch: "to_open",
  });
  await save(id1, { title: "Bio finals" }, 1);
  expect(await call("select finish_switch('open seal')")).toEqual({
    finish_switch: "open",
  });
  expect(await lock()).toMatchObject({
    kind: "open",
    key_id: "k1",
    sealed_kind: "open seal",
  });
  expect(await call("select count(*)::int as n from devices")).toEqual({
    n: 0,
  });
});

test("one switch has to finish before the next starts", async () => {
  await as(ann);
  await pg.exec("select start_private('k1', 'wrapped', 'seal')");
  await expect(pg.exec("select start_open('x')")).rejects.toThrow(
    "Finish the switch",
  );
  await expect(pg.exec("select start_private('k2', 'w', 's')")).rejects.toThrow(
    "Finish the switch",
  );
  // Choosing Open never undoes Private.
  await pg.exec("select choose_open()");
  expect(await lock()).toMatchObject({ kind: "to_private" });
});

test("approving a device: answered by one approved device, wrong numbers count, and the key passes locked", async () => {
  await as(ann);
  await pg.exec(
    "select start_private('k1', 'wrapped', 'seal'); select finish_switch('done')",
  );
  const { request_device: request } = await call<string>(
    `select request_device('${phone}', 'Android phone', 'hash')`,
  );
  // The new device can't show its key before an approved device answered.
  expect(
    await call("select reveal_request($1, 'new', 'n1')", [request]),
  ).toEqual({ reveal_request: false });
  // A device can't answer its own request.
  expect(
    await call(`select answer_request($1, 'old', 'o1', '${phone}', 'x')`, [
      request,
    ]),
  ).toEqual({
    answer_request: false,
  });
  expect(
    await call(
      `select answer_request($1, 'old', 'o1', '${laptop}', 'Windows laptop')`,
      [request],
    ),
  ).toEqual({
    answer_request: true,
  });
  expect(
    await call(`select answer_request($1, 'other', 'o2', '${laptop}', 'x')`, [
      request,
    ]),
  ).toEqual({
    answer_request: false,
  });
  expect(
    await call("select reveal_request($1, 'new', 'n1')", [request]),
  ).toEqual({ reveal_request: true });
  expect(await call("select wrong_number($1)", [request])).toEqual({
    wrong_number: 2,
  });
  expect(
    await call("select approve_request($1, 'k0', 'locked')", [request]),
  ).toEqual({ approve_request: false });
  expect(
    await call("select approve_request($1, 'k1', 'locked')", [request]),
  ).toEqual({ approve_request: true });
  expect(
    await call("select status, wrapped_key, old_label from device_requests"),
  ).toEqual({
    status: "approved",
    wrapped_key: "locked",
    old_label: "Windows laptop",
  });
  expect(await call("select label from devices")).toEqual({
    label: "Android phone",
  });
});

test("three wrong numbers, a cancel or 10 minutes end a request", async () => {
  await as(ann);
  await pg.exec(
    "select start_private('k1', 'wrapped', 'seal'); select finish_switch('done')",
  );
  const ask = async () =>
    (
      await call<string>(
        `select request_device('${phone}', 'Android phone', 'hash')`,
      )
    ).request_device;
  let request = await ask();
  await call(
    `select answer_request($1, 'old', 'o1', '${laptop}', 'Windows laptop')`,
    [request],
  );
  await call("select wrong_number($1)", [request]);
  await call("select wrong_number($1)", [request]);
  expect(await call("select wrong_number($1)", [request])).toEqual({
    wrong_number: 0,
  });
  expect(
    await call("select status from device_requests where id = $1", [request]),
  ).toEqual({ status: "cancelled" });

  request = await ask();
  await pg.exec(`select cancel_request('${request}')`);
  expect(
    await call("select status from device_requests where id = $1", [request]),
  ).toEqual({ status: "cancelled" });

  request = await ask();
  await pg.exec(
    `reset role; update device_requests set created_at = now() - interval '11 minutes'`,
  );
  await as(ann);
  expect(
    await call(`select answer_request($1, 'old', 'o1', '${laptop}', 'x')`, [
      request,
    ]),
  ).toEqual({
    answer_request: false,
  });
});

test("only an account that is private can ask for approval, and a new key cancels old requests", async () => {
  await as(ann);
  await expect(
    pg.exec(`select request_device('${phone}', 'x', 'hash')`),
  ).rejects.toThrow("not private");
  await pg.exec(
    "select start_private('k1', 'wrapped', 'seal'); select finish_switch('done')",
  );
  await pg.exec(`select request_device('${phone}', 'x', 'hash')`);
  await pg.exec("select start_open('s'); select finish_switch('s')");
  await pg.exec("select start_private('k2', 'w', 's')");
  expect(await call("select status from device_requests")).toEqual({
    status: "cancelled",
  });
});

test("nobody sees or answers someone else's lock, devices or requests", async () => {
  await as(ann);
  await pg.exec(
    "select start_private('k1', 'wrapped', 'seal'); select finish_switch('done')",
  );
  const { request_device: request } = await call<string>(
    `select request_device('${phone}', 'x', 'hash')`,
  );
  await pg.exec(`select add_device('${laptop}', 'Windows laptop')`);
  await as(ben);
  expect(await lock()).toBeNull();
  expect((await pg.query("select * from devices")).rows).toEqual([]);
  expect((await pg.query("select * from device_requests")).rows).toEqual([]);
  expect(
    await call(`select answer_request($1, 'old', 'o1', '${laptop}', 'x')`, [
      request,
    ]),
  ).toEqual({
    answer_request: false,
  });
  await expect(
    pg.exec("update account_locks set kind = 'open'"),
  ).rejects.toThrow();
  await expect(
    pg.exec(
      "insert into devices values (gen_random_uuid(), gen_random_uuid(), 'x')",
    ),
  ).rejects.toThrow();
});

test("a new recovery code needs an email code and the current key", async () => {
  await as(ann);
  await pg.exec(
    "select start_private('k1', 'wrapped', 'seal'); select finish_switch('done')",
  );
  await expect(pg.exec("select set_recovery('k0', 'new')")).rejects.toThrow(
    "changed meanwhile",
  );
  await as(ann, 3600);
  await expect(pg.exec("select set_recovery('k1', 'new')")).rejects.toThrow(
    "email code",
  );
  await as(ann);
  await pg.exec("select set_recovery('k1', 'new')");
  expect(await lock()).toMatchObject({ wrapped_key: "new" });
});

test("Start fresh deletes the locked neotes, and new ones get higher numbers than any before", async () => {
  await as(ann);
  await save(id1, { title: "a" }, 0);
  await save(id1, { title: "b" }, 1);
  await pg.exec("select start_private('k1', 'wrapped', 'seal')");
  await save(id1, sealed("k1"), 2);
  await pg.exec("select finish_switch('done')");
  await as(ann, 3600);
  await expect(pg.exec("select start_fresh()")).rejects.toThrow("email code");
  await as(ann);
  await pg.exec("select start_fresh()");
  expect(await lock()).toMatchObject({
    kind: "none",
    key_id: null,
    wrapped_key: null,
  });
  expect((await pg.query("select * from notes")).rows).toEqual([]);
  // A device that had seen rev 3 still sees what comes next.
  expect(await save(id2, { title: "new" }, 0)).toMatchObject({
    saved: true,
    rev: 4,
  });
});

test("the admin sees each account type, and can't change it", async () => {
  await pg.exec(`reset role; insert into admins values ('${ben}')`);
  await as(ann);
  await pg.exec(
    "select start_private('k1', 'wrapped', 'seal'); select finish_switch('done')",
  );
  await as(ben);
  const people = (
    await pg.query<{ email: string; account: string }>(
      "select email, account from admin_people() order by email",
    )
  ).rows;
  expect(people).toEqual([
    { email: "ann@example.com", account: "private" },
    { email: "ben@example.com", account: "none" },
  ]);
  await expect(
    pg.exec(`update account_locks set kind = 'open' where user_id = '${ann}'`),
  ).rejects.toThrow();
  await pg.exec(`reset role; delete from admins`);
});

test("a deactivated account can't change its lock", async () => {
  await pg.exec(
    `reset role; insert into people (user_id, deactivated) values ('${ann}', true)`,
  );
  await as(ann);
  await expect(pg.exec("select choose_open()")).rejects.toThrow("deactivated");
  await pg.exec(`reset role; delete from people`);
});
