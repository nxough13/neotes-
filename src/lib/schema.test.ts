import { PGlite } from "@electric-sql/pglite";
import schema from "../../supabase/schema.sql?raw";
import { beforeAll, beforeEach, expect, test } from "vitest";

/** Runs the real supabase/schema.sql in a small Postgres, with stand-ins for Supabase's parts. */
const pg = new PGlite();
const ann = "00000000-0000-4000-8000-00000000000a";
const ben = "00000000-0000-4000-8000-00000000000b";
const id = "00000000-0000-4000-8000-000000000001";

beforeAll(async () => {
  await pg.exec(`
    create role anon; create role authenticated;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create publication supabase_realtime;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    insert into auth.users values ('${ann}'), ('${ben}');
  `);
  await pg.exec(schema);
}, 30_000);

const as = (role: string, user = "") =>
  pg.exec(`reset role; set test.uid = '${user}'; set role ${role}`);
const save = async (title: string | null, base: number) =>
  (
    await pg.query<{
      saved: boolean;
      rev: number;
      data: { title: string } | null;
    }>("select * from save_note($1, $2, $3)", [id, title && { title }, base])
  ).rows[0];
const read = async () =>
  (await pg.query("select id, data, rev from notes")).rows;

beforeEach(async () => {
  await pg.exec("reset role; delete from notes");
});

test("a save only succeeds on top of the newest copy", async () => {
  await as("authenticated", ann);
  expect(await save("one", 0)).toEqual({ saved: true, rev: 1, data: null });
  expect(await save("two", 1)).toEqual({ saved: true, rev: 2, data: null });
  expect(await save("late", 1)).toEqual({
    saved: false,
    rev: 2,
    data: { title: "two" },
  });
  expect(await save(null, 2)).toEqual({ saved: true, rev: 3, data: null });
  expect(await read()).toEqual([{ id, data: null, rev: 3 }]);
});

test("nobody can read or change someone else's notes", async () => {
  await as("authenticated", ann);
  await save("private", 0);
  await as("authenticated", ben);
  expect(await read()).toEqual([]);
  // The same id is a separate note for someone else.
  expect(await save("mine", 0)).toMatchObject({ saved: true });
  await expect(pg.query("update notes set data = '{}'")).rejects.toThrow(
    /permission denied/,
  );
  await expect(pg.query("delete from notes")).rejects.toThrow(
    /permission denied/,
  );
  await as("authenticated", ann);
  expect(await read()).toMatchObject([{ data: { title: "private" } }]);
  await as("anon");
  await expect(read()).rejects.toThrow(/permission denied/);
  await expect(save("x", 0)).rejects.toThrow(/permission denied/);
});
