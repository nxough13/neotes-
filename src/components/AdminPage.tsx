import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, Search, X } from "lucide-react";
import "../lib/theme";
import {
  adminPeople,
  adminRemove,
  adminSetActive,
  amAdmin,
  useCloud,
  type Person,
} from "../lib/cloud";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const startOfToday = () => new Date(new Date().setHours(0, 0, 0, 0)).getTime();

function ago(iso: string | null) {
  if (!iso) return "Never";
  const at = new Date(iso).getTime();
  const gap = Date.now() - at;
  if (gap < 2 * MIN) return "Now";
  if (gap < HOUR) return `${Math.round(gap / MIN)} min ago`;
  if (at >= startOfToday()) {
    const hours = Math.round(gap / HOUR);
    return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  }
  if (at >= startOfToday() - DAY) return "Yesterday";
  return `${Math.max(2, Math.round((startOfToday() - at) / DAY) + 1)} days ago`;
}

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const clock = (date: Date) =>
  date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

function exactWhen(iso: string | null) {
  if (!iso) return "Never";
  const at = new Date(iso);
  if (at.getTime() >= startOfToday()) return `Today, ${clock(at)}`;
  if (at.getTime() >= startOfToday() - DAY) return `Yesterday, ${clock(at)}`;
  return `${longDate(iso)}, ${clock(at)}`;
}

/** AI uses are counted per day in UTC, so they start over at midnight UTC. */
const aiResetTime = () => {
  const next = new Date();
  next.setUTCHours(24, 0, 0, 0);
  return clock(next);
};

const notCleared = (person: Person, done: string) =>
  `${displayName(person)} is ${done}, but the reminders already waiting for them could not be cleared, so their phone may still get some for up to two weeks.`;

const displayName = (person: Person) => person.name ?? "No name";
const initial = (person: Person) =>
  (person.name ?? person.email).trim().charAt(0).toUpperCase() || "?";

const card = "rounded-tile border-2 border-ink bg-surface";
const button =
  "min-h-11 rounded-button border-2 border-ink px-3 py-2 text-left font-bold shadow-button active:translate-x-0.5 active:translate-y-0.5 active:shadow-pressed disabled:opacity-50";

type Data = {
  people: Person[];
  ai: { counts: Record<string, number>; perDay: number };
};

/** The admin dashboard at /admin. What it may show and do is checked on the server. */
/** The account type. Older servers, before private-accounts.sql, don't say. */
const accountName = (account?: string) =>
  ({
    private: "Private",
    open: "Open",
    to_private: "Switching",
    to_open: "Switching",
    none: "Not chosen yet",
  })[account ?? "none"] ?? "Not chosen yet";

export function AdminPage() {
  const cloud = useCloud();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [updated, setUpdated] = useState<Date | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "deactivated">("all");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [justDeactivated, setJustDeactivated] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Person | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setProblem(null);
    try {
      setData(await adminPeople());
      setUpdated(new Date());
    } catch (error) {
      setProblem(`Could not load the people: ${(error as Error).message}`);
    }
  }, []);

  useEffect(() => {
    document.title = "Neotes admin";
    if (!cloud.email) {
      setAllowed(null);
      return;
    }
    void amAdmin().then((yes) => {
      setAllowed(yes);
      if (yes) void load();
    });
  }, [cloud.email, load]);

  const people = data?.people ?? [];
  const ai = (person: Person) => data?.ai.counts[person.id] ?? 0;
  const perDay = data?.ai.perDay ?? 10;

  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    return people
      .filter((person) => filter === "all" || person.deactivated)
      .filter(
        (person) =>
          !words ||
          person.email.toLowerCase().includes(words) ||
          (person.name ?? "").toLowerCase().includes(words),
      )
      .sort(
        (a, b) => (b.admin ? 1 : 0) - (a.admin ? 1 : 0) || when(b) - when(a),
      );
  }, [people, filter, query]);

  const open = people.find((person) => person.id === openId) ?? null;

  const setActive = async (person: Person, active: boolean) => {
    setBusy(true);
    setProblem(null);
    try {
      const cleared = await adminSetActive(person.id, active);
      setJustDeactivated(active ? null : person.id);
      await load();
      if (!cleared) setProblem(notCleared(person, "deactivated"));
    } catch (error) {
      setProblem(
        `Could not ${active ? "reactivate" : "deactivate"} ${displayName(person)}: ${(error as Error).message}`,
      );
    }
    setBusy(false);
  };

  const remove = async (person: Person) => {
    setBusy(true);
    setProblem(null);
    try {
      const cleared = await adminRemove(person.id);
      setRemoving(null);
      setOpenId(null);
      setJustDeactivated(null);
      await load();
      if (!cleared) setProblem(notCleared(person, "removed"));
    } catch (error) {
      setProblem(
        `Could not remove ${displayName(person)}: ${(error as Error).message}`,
      );
    }
    setBusy(false);
  };

  if (!cloud.available || !cloud.email || allowed === false) {
    return (
      <Shell>
        <div
          className={`${card} mx-auto mt-16 flex max-w-sm flex-col gap-3 p-5`}
        >
          <h1 className="font-display text-xl font-bold">Admin</h1>
          <p>
            {!cloud.email
              ? "Sign in to Neotes first, with the admin account."
              : "This page is only for the admin of Neotes."}
          </p>
          <a href="/" className={`${button} self-start bg-todo text-on-type`}>
            Go to Neotes
          </a>
        </div>
      </Shell>
    );
  }

  const today = startOfToday();
  const tiles: [number, string][] = [
    [people.length, "people"],
    [
      people.filter(
        (person) =>
          !person.deactivated &&
          person.last_active &&
          new Date(person.last_active).getTime() >= today,
      ).length,
      "active today",
    ],
    [
      people.filter(
        (person) => Date.now() - new Date(person.joined).getTime() < 7 * DAY,
      ).length,
      "new this week",
    ],
    [
      Object.values(data?.ai.counts ?? {}).reduce(
        (sum, count) => sum + count,
        0,
      ),
      "AI uses today",
    ],
  ];
  const deactivatedCount = people.filter((person) => person.deactivated).length;
  const undoPerson = people.find(
    (person) => person.id === justDeactivated && person.deactivated,
  );

  return (
    <Shell>
      <header className="flex items-center gap-3 border-b-2 border-ink px-4 py-3 md:px-6">
        <a href="/" className="font-display text-2xl font-bold">
          neotes<span className="text-accent">.</span>
        </a>
        <span className="rounded-full border-2 border-ink bg-todo px-2.5 py-0.5 text-xs font-bold text-on-type uppercase">
          Admin
        </span>
        <span className="flex-1" />
        <span className="text-sm opacity-75 max-sm:sr-only">
          {updated ? `Updated ${clock(updated)}` : "Loading"}
        </span>
        <button
          type="button"
          aria-label="Refresh"
          onClick={() => void load()}
          className="grid size-10 place-items-center rounded-button border-2 border-ink"
        >
          <RefreshCw size={18} strokeWidth={2.4} />
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-4 md:p-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {tiles.map(([value, label]) => (
              <div key={label} className={`${card} p-3`}>
                <div className="font-display text-3xl font-bold">
                  {data ? value : "–"}
                </div>
                <div className="text-sm">{label}</div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(["all", "deactivated"] as const).map((one) => (
              <button
                key={one}
                type="button"
                aria-pressed={filter === one}
                onClick={() => setFilter(one)}
                className={`h-10 rounded-full border-2 border-ink px-4 font-bold ${filter === one ? "bg-ink text-surface" : ""}`}
              >
                {one === "all"
                  ? `All ${people.length}`
                  : `Deactivated ${deactivatedCount}`}
              </button>
            ))}
            <label className="flex h-10 min-w-48 flex-1 items-center gap-2 rounded-full border-2 border-ink bg-paper px-3">
              <Search size={16} strokeWidth={2.4} />
              <input
                type="search"
                aria-label="Search by name or email"
                placeholder="Search by name or email"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="min-w-0 flex-1 bg-transparent outline-none"
              />
            </label>
          </div>

          {problem && (
            <p role="alert" className="font-bold">
              {problem}
            </p>
          )}

          {/* Desktop: a table. */}
          <div className={`${card} hidden overflow-hidden md:block`}>
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b-2 border-ink text-xs uppercase">
                  <th className="px-4 py-2.5">Person</th>
                  <th className="px-3 py-2.5">Joined</th>
                  <th className="px-3 py-2.5">Last active</th>
                  <th className="px-3 py-2.5">Account</th>
                  <th className="px-4 py-2.5">AI today</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((person) => (
                  <tr
                    key={person.id}
                    onClick={() => setOpenId(person.id)}
                    className={`cursor-pointer border-b border-rule last:border-0 ${openId === person.id ? "bg-paper" : "hover:bg-paper"}`}
                  >
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        className="flex items-center gap-3 text-left"
                        onClick={() => setOpenId(person.id)}
                      >
                        <Avatar person={person} />
                        <span className="min-w-0">
                          <span
                            className={`block font-bold ${person.name ? "" : "opacity-70"}`}
                          >
                            {displayName(person)}
                            {person.admin && <Badge>Admin</Badge>}
                          </span>
                          <span className="block wrap-anywhere opacity-75">
                            {person.email}
                          </span>
                        </span>
                      </button>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {shortDate(person.joined)}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {person.deactivated ? (
                        <Badge tone="todo">Deactivated</Badge>
                      ) : (
                        ago(person.last_active)
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {accountName(person.account)}
                    </td>
                    <td className="px-4 py-2.5">
                      <AiBar used={ai(person)} perDay={perDay} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data && shown.length === 0 && <p className="p-4">Nobody here.</p>}
          </div>

          {/* Phone: a list. */}
          <ul className={`${card} divide-y divide-rule md:hidden`}>
            {shown.map((person) => (
              <li key={person.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(person.id)}
                  className="flex w-full items-center gap-3 px-3 py-3 text-left"
                >
                  <Avatar person={person} />
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block font-bold ${person.name ? "" : "opacity-70"}`}
                    >
                      {displayName(person)}
                    </span>
                    <span className="block truncate text-sm opacity-75">
                      {person.email}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-sm">
                    {person.deactivated ? (
                      <Badge tone="todo">Deactivated</Badge>
                    ) : (
                      <>
                        <span className="block">{ago(person.last_active)}</span>
                        <span className="block opacity-75">
                          {accountName(person.account)}
                        </span>
                        <span
                          className={`block ${ai(person) >= perDay ? "font-bold text-accent" : "opacity-75"}`}
                        >
                          {ai(person)}/{perDay} AI
                        </span>
                      </>
                    )}
                  </span>
                </button>
              </li>
            ))}
            {data && shown.length === 0 && (
              <li className="p-4">Nobody here.</li>
            )}
          </ul>
        </main>

        {open && (
          <aside
            aria-label={`About ${displayName(open)}`}
            className="fixed inset-0 z-30 flex flex-col gap-4 overflow-y-auto bg-surface p-5 pb-24 md:static md:z-auto md:w-96 md:shrink-0 md:border-l-2 md:border-ink"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase">Person</span>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setOpenId(null)}
                className="grid size-10 place-items-center rounded-button border-2 border-ink"
              >
                <X size={18} strokeWidth={2.4} />
              </button>
            </div>
            <div className="flex items-center gap-3">
              <Avatar person={open} big />
              <div className="min-w-0">
                <h2 className="font-display text-xl font-bold">
                  {displayName(open)}
                </h2>
                <p className="wrap-anywhere opacity-75">{open.email}</p>
              </div>
            </div>
            {justDeactivated === open.id && open.deactivated && (
              <p className={`${card} bg-paper p-3`}>
                <b>Deactivated just now.</b> {firstName(open)} can't sign in or
                sync. The synced neotes are kept.
              </p>
            )}
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="opacity-75">Status</dt>
              <dd className="font-bold">
                {open.deactivated ? "Deactivated" : "Active"}
              </dd>
              <dt className="opacity-75">Account</dt>
              <dd>
                {accountName(open.account)}
                <span className="block opacity-75">
                  Only the person can change this, from their own device.
                </span>
              </dd>
              <dt className="opacity-75">Joined</dt>
              <dd>{longDate(open.joined)}</dd>
              <dt className="opacity-75">Last active</dt>
              <dd>{exactWhen(open.last_active)}</dd>
              <dt className="opacity-75">AI uses today</dt>
              <dd>
                {ai(open)} of {perDay}
                {ai(open) >= perDay && (
                  <span className="block font-bold text-accent">
                    Limit reached. Resets at {aiResetTime()}.
                  </span>
                )}
              </dd>
            </dl>
            {open.admin ? (
              <p className="text-sm">
                This is the admin account, so it can't be deactivated or removed
                here.
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void setActive(open, open.deactivated)}
                  className={`${button} bg-todo text-on-type`}
                >
                  {open.deactivated ? "Reactivate" : "Deactivate"}
                  <span className="block font-normal">
                    {open.deactivated
                      ? `Lets ${firstName(open)} sign in and sync again.`
                      : "Blocks sign-in and sync. You can undo it anytime."}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setRemoving(open)}
                  className={`${button} border-accent text-accent`}
                >
                  Remove account
                  <span className="block font-normal">
                    Deletes the account for good. Asks you first.
                  </span>
                </button>
              </div>
            )}
            <p className="mt-auto text-sm opacity-75">
              Neotes, titles and PINs are private, so they never show here.
            </p>
          </aside>
        )}
      </div>

      {undoPerson && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-4 rounded-button border-2 border-ink bg-ink px-4 py-2.5 text-surface shadow-button"
        >
          <span>{displayName(undoPerson)} deactivated</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void setActive(undoPerson, true)}
            className="font-bold text-todo underline"
          >
            Undo
          </button>
        </div>
      )}

      {removing && (
        <RemovePopup
          person={removing}
          busy={busy}
          onCancel={() => setRemoving(null)}
          onRemove={() => void remove(removing)}
        />
      )}
    </Shell>
  );
}

const when = (person: Person) =>
  person.last_active ? new Date(person.last_active).getTime() : 0;
const firstName = (person: Person) =>
  person.name?.split(/\s+/)[0] ?? "This person";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-dvh flex-col bg-surface text-ink">{children}</div>
  );
}

function Avatar({ person, big }: { person: Person; big?: boolean }) {
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full border-2 border-ink font-display font-bold text-on-type ${big ? "size-12 text-xl" : "size-9"} ${person.deactivated ? "bg-password" : "bg-notes"}`}
    >
      {initial(person)}
    </span>
  );
}

function Badge({
  children,
  tone,
}: {
  children: React.ReactNode;
  tone?: "todo";
}) {
  return (
    <span
      className={`ml-2 inline-block rounded-full border-2 border-ink px-2 text-xs font-bold ${tone ? "bg-todo text-on-type" : ""}`}
    >
      {children}
    </span>
  );
}

function AiBar({ used, perDay }: { used: number; perDay: number }) {
  const full = used >= perDay;
  return (
    <span className="flex items-center gap-2">
      <span
        className={`w-10 tabular-nums ${full ? "font-bold text-accent" : ""}`}
      >
        {used}/{perDay}
      </span>
      <span className="h-2 w-20 overflow-hidden rounded-full border-2 border-ink">
        <span
          className={`block h-full ${full ? "bg-accent" : "bg-reviewer"}`}
          style={{ width: `${Math.min(100, (used / perDay) * 100)}%` }}
        />
      </span>
    </span>
  );
}

function RemovePopup({
  person,
  busy,
  onCancel,
  onRemove,
}: {
  person: Person;
  busy: boolean;
  onCancel: () => void;
  onRemove: () => void;
}) {
  const [typed, setTyped] = useState("");
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => box.current?.focus(), []);
  const ready = typed.trim() === "REMOVE";
  const who = person.name ? firstName(person) : "their";
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6">
      <div
        aria-hidden
        className="fixed inset-0"
        style={{ background: "rgb(0 0 0 / 0.55)" }}
        onClick={onCancel}
      />
      <form
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="remove-title"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready && !busy) onRemove();
        }}
        className="relative flex w-full max-w-md flex-col gap-3 rounded-t-tile border-2 border-ink bg-surface p-5 md:rounded-tile"
      >
        <h2 id="remove-title" className="font-display text-xl font-bold">
          Remove {displayName(person)}?
        </h2>
        <p className="font-bold">This can't be undone.</p>
        <ul className="list-disc pl-5 text-sm">
          <li>Deletes the account, {person.email}</li>
          <li>Deletes the synced neotes</li>
          <li>
            Neotes saved on {person.name ? `${who}'s` : "their"} own devices
            stay there
          </li>
        </ul>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Type REMOVE to confirm
          <input
            ref={box}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoComplete="off"
            className="h-11 rounded-button border-2 border-ink bg-paper px-3 outline-none"
          />
        </label>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="h-11 rounded-button px-4 font-bold"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!ready || busy}
            className="h-11 rounded-button border-2 border-ink bg-accent px-4 font-bold text-on-type disabled:opacity-50"
          >
            {busy ? "Removing…" : "Remove for good"}
          </button>
        </div>
      </form>
    </div>
  );
}
