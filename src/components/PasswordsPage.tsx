import { useCallback, useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { KeyRound, Lock, Plus, Search, ShieldCheck } from "lucide-react";
import { hasUnsaved, saveNow, saveSoon } from "../lib/autosave";
import { quickBrands } from "../lib/brands";
import { db, updateNote } from "../lib/db";
import { CLEAR_AFTER_SECONDS, copySecret } from "../lib/secretCopy";
import {
  changePin,
  changeSyncedPin,
  createPin,
  eraseVault,
  keepUnlocked,
  lockVault,
  makeSynced,
  newAccount,
  rememberCount,
  seal,
  syncedPinProblem,
  unlockSynced,
  unlockVault,
  unseal,
  useVaultOpen,
  vaultAttrs,
  type Account,
} from "../lib/vault";
import { AccountRow } from "./AccountRow";
import { BrandLogo } from "./BrandLogo";
import { HowEncrypted } from "./HowEncrypted";
import { IconButton } from "./IconButton";
import { PageFrame, type PageProps } from "./PageFrame";
import { PinForm, pinProblem } from "./PinForm";
import { Sheet } from "./Sheet";
import { bigButton } from "./styles";
import { TitleInput } from "./TitleInput";
import { useMiniGuide } from "../lib/guide";

/** One neote with many accounts, behind the PIN. */
export function PasswordsPage(props: PageProps) {
  useMiniGuide("password");
  const { note } = props;
  const open = useVaultOpen(note.content);
  const { synced, count } = vaultAttrs(note.content);
  const [sheet, setSheet] = useState<"pin" | "sync" | null>(null);
  const below = useRef<HTMLDivElement>(null);

  return (
    <PageFrame
      {...props}
      buttons={
        open && (
          <>
            {!synced && (
              <IconButton
                icon={ShieldCheck}
                label="Sync to your other devices"
                onClick={() => setSheet("sync")}
              />
            )}
            <IconButton
              icon={KeyRound}
              label="Change PIN"
              onClick={() => setSheet("pin")}
            />
            <IconButton icon={Lock} label="Lock now" onClick={lockVault} />
          </>
        )
      }
      sheet={
        open &&
        sheet &&
        (sheet === "sync" ? (
          <StartSyncing key="sync" note={note} onClose={() => setSheet(null)} />
        ) : synced ? (
          <ChangeSyncedPin
            key="pin"
            note={note}
            onClose={() => setSheet(null)}
          />
        ) : (
          <ChangePin key="pin" onClose={() => setSheet(null)} />
        ))
      }
    >
      <div
        // Reading along counts as using it, so moving the mouse here keeps it open.
        onPointerMove={keepUnlocked}
        onPointerDown={keepUnlocked}
        onKeyDown={keepUnlocked}
        className="flex min-h-full flex-col px-4 pt-4 pb-6"
      >
        <TitleInput
          note={note}
          onNext={() =>
            below.current?.querySelector<HTMLElement>("input, button")?.focus()
          }
        />
        <p className="flex justify-between gap-3 text-xs font-bold uppercase opacity-75">
          {synced ? "Synced + PIN" : "This device only"} · Locks after 5 min
          {!synced && <span className="shrink-0">{count} saved</span>}
        </p>
        <HowEncrypted synced={Boolean(synced)} />
        <div ref={below} className="mt-3 flex flex-1 flex-col">
          {open ? (
            <Accounts note={note} />
          ) : synced ? (
            <LockedSynced note={note} />
          ) : (
            <Locked />
          )}
        </div>
      </div>
    </PageFrame>
  );
}

function Locked() {
  const hasPin = useLiveQuery(async () => Boolean(await db.vault.get("vault")));
  const [forgot, setForgot] = useState(false);
  if (hasPin === undefined) return null;

  if (!hasPin) {
    return (
      <>
        <h2 className="mb-1 font-display text-lg font-bold">
          Make a PIN for your passwords
        </h2>
        <p className="mb-3 text-sm">
          Use 6 or more numbers or letters. Longer is safer. Keep it somewhere
          safe: without it, nobody can get your passwords back.
        </p>
        <PinForm
          key="new"
          fields={["New PIN", "Same PIN again"]}
          submit="Save PIN"
          onSubmit={async ([pin, again]) => {
            const problem = pinProblem(pin, again);
            if (!problem) await createPin(pin);
            return problem;
          }}
        />
      </>
    );
  }

  return (
    <>
      <h2 className="mb-3 flex items-center gap-2 font-display text-lg font-bold">
        <Lock size={18} strokeWidth={2.4} aria-hidden /> Locked
      </h2>
      <PinForm
        key="unlock"
        fields={["PIN"]}
        submit="Unlock"
        onSubmit={async ([pin]) =>
          (await unlockVault(pin)) ? null : "That PIN is not right."
        }
      >
        {forgot ? (
          <div className="rounded-button border-2 border-ink p-3 text-sm">
            <p>
              Your PIN cannot be looked up or reset. You can only start over,
              which{" "}
              <b>erases every password marked "This device only"</b>, in all
              your Passwords neotes on this device. This cannot be undone.
              Synced Passwords neotes have their own PIN and are not erased.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setForgot(false)}
                className={`${bigButton} bg-surface`}
              >
                Keep them
              </button>
              <button
                type="button"
                onClick={() => void eraseVault()}
                className={`${bigButton} bg-accent text-on-type`}
              >
                Erase these passwords
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setForgot(true)}
            className="self-start text-sm underline"
          >
            Forgot your PIN?
          </button>
        )}
      </PinForm>
    </>
  );
}

function LockedSynced({ note }: Pick<PageProps, "note">) {
  const [forgot, setForgot] = useState(false);
  return (
    <>
      <h2 className="mb-1 flex items-center gap-2 font-display text-lg font-bold">
        <Lock size={18} strokeWidth={2.4} aria-hidden /> Locked
      </h2>
      <p className="mb-3 text-sm">
        These passwords are synced. Use the PIN you made for them.
      </p>
      <PinForm
        key="unlock-synced"
        fields={["PIN"]}
        submit="Unlock"
        onSubmit={async ([pin]) =>
          (await unlockSynced(note.content, pin))
            ? null
            : "That PIN is not right."
        }
      >
        {forgot ? (
          <p className="rounded-button border-2 border-ink p-3 text-sm">
            This PIN cannot be looked up or reset, by anyone. Without it these
            passwords cannot be opened. If it was changed on another device, use
            the new one.
          </p>
        ) : (
          <button
            type="button"
            onClick={() => setForgot(true)}
            className="self-start text-sm underline"
          >
            Forgot the PIN?
          </button>
        )}
      </PinForm>
    </>
  );
}

/** Turns a "This device only" neote into a synced one, with its own PIN. */
function StartSyncing({
  note,
  onClose,
}: Pick<PageProps, "note"> & { onClose: () => void }) {
  return (
    <Sheet title="Sync these passwords" onClose={onClose}>
      <SyncedPinNotes />
      <PinForm
        fields={["PIN for synced passwords", "Same PIN again"]}
        submit="Start syncing"
        onSubmit={async ([pin, again]) => {
          const problem = syncedPinProblem(pin, again);
          if (problem) return problem;
          // Anything still being typed goes in first, sealed the old way, then it is all moved.
          await saveNow();
          const accounts = await unseal(
            (await db.notes.get(note.id))?.content ?? null,
          );
          await updateNote(note.id, {
            content: await makeSynced(accounts, pin),
            deviceOnly: false,
          });
          onClose();
          return null;
        }}
      />
    </Sheet>
  );
}

/** What to know before making a PIN for synced passwords. */
export function SyncedPinNotes() {
  return (
    <ul className="mb-3 list-disc space-y-1 pl-5 text-sm">
      <li>
        Your passwords are scrambled with this PIN on this device before they
        are synced. The PIN is never sent anywhere, so the online copy cannot be
        read without it.
      </li>
      <li>Use 8 or more characters, with both letters and numbers.</li>
      <li>
        <b>Nobody can recover a forgotten PIN</b>, not even Neotes. Without it
        these passwords are gone.
      </li>
      <li>Type the same PIN on your other devices to open them there.</li>
    </ul>
  );
}

function ChangeSyncedPin({
  note,
  onClose,
}: Pick<PageProps, "note"> & { onClose: () => void }) {
  return (
    <Sheet title="Change PIN" onClose={onClose}>
      <p className="mb-3 text-sm">
        This changes the PIN on all your devices. The others will ask for the
        new one.
      </p>
      <PinForm
        fields={["PIN now", "New PIN", "New PIN again"]}
        submit="Change PIN"
        onSubmit={async ([now, pin, again]) => {
          const problem = syncedPinProblem(pin, again);
          if (problem) return problem;
          await saveNow();
          const content = (await db.notes.get(note.id))?.content ?? null;
          const next = await changeSyncedPin(content, now, pin);
          if (!next) return "Your PIN now is not right.";
          await updateNote(note.id, { content: next });
          onClose();
          return null;
        }}
      />
    </Sheet>
  );
}

function ChangePin({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Change PIN" onClose={onClose}>
      <PinForm
        fields={["PIN now", "New PIN", "New PIN again"]}
        submit="Change PIN"
        onSubmit={async ([now, pin, again]) => {
          const problem = pinProblem(pin, again);
          if (problem) return problem;
          if (!(await changePin(now, pin))) return "Your PIN now is not right.";
          onClose();
          return null;
        }}
      />
    </Sheet>
  );
}

function Accounts({ note }: Pick<PageProps, "note">) {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  /** The scrambled text that `accounts` came from, to notice changes made elsewhere. */
  const known = useRef<string | undefined>(undefined);
  const writing = useRef(Promise.resolve());
  /** Which key to seal with comes from the neote as it is now, which a PIN change replaces. */
  const latest = useRef(note.content);
  latest.current = note.content;

  const change = useCallback(
    (next: Account[]) => {
      setAccounts(next);
      const sealing = seal(next, latest.current);
      // In order, so an older change never lands after a newer one.
      writing.current = writing.current
        .then(async () => {
          const content = await sealing;
          known.current = vaultAttrs(content).sealed!.data;
          rememberCount(note.id, content, next.length);
          saveSoon(note.id, { content });
        })
        .catch((error) => {
          console.error(error);
          setMessage("Could not save. Try again.");
        });
    },
    [note.id],
  );

  useEffect(() => {
    const { sealed } = vaultAttrs(note.content);
    if (hasUnsaved(note.id) || (sealed && sealed.data === known.current))
      return;
    let stale = false;
    unseal(note.content)
      .then((found) => {
        if (stale) return;
        setUnreadable(false);
        if (sealed) {
          known.current = sealed.data;
          rememberCount(note.id, note.content, found.length);
          setAccounts(found);
        } else {
          change(found);
        }
      })
      .catch((error) => {
        console.error(error);
        if (!stale) setUnreadable(true);
      });
    return () => {
      stale = true;
    };
  }, [note.id, note.content, change]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 4000);
    return () => clearTimeout(timer);
  }, [message]);

  if (unreadable) {
    return (
      <p>
        These accounts were saved with an older PIN, so they cannot be opened
        anymore.
      </p>
    );
  }
  if (!accounts) return null;

  const add = (name: string) => {
    const account = newAccount(name);
    setQuery("");
    setOpenId(account.id);
    change([...accounts, account]);
  };

  const copy = async (what: string, text: string, secret: boolean) => {
    try {
      await (secret ? copySecret(text) : navigator.clipboard.writeText(text));
      setMessage(
        `${what} copied.${secret ? ` Cleared in ${CLEAR_AFTER_SECONDS} seconds.` : ""}`,
      );
    } catch (error) {
      console.error(error);
      setMessage("Could not copy");
    }
  };

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = accounts.filter((account) => {
    const text = `${account.name} ${account.username} ${account.website} ${account.notes}`;
    return words.every((word) => text.toLowerCase().includes(word));
  });

  return (
    <>
      <div
        role="group"
        aria-label="Add an account"
        className="flex flex-wrap items-center gap-1.5 rounded-button border-2 border-dashed border-ink/50 p-2"
      >
        <span className="mr-0.5 text-sm font-bold">Add:</span>
        {quickBrands.map(({ name }) => (
          <button
            key={name}
            type="button"
            title={name}
            aria-label={`Add ${name}`}
            onClick={() => add(name)}
          >
            <BrandLogo name={name} />
          </button>
        ))}
        <button
          type="button"
          title="Other"
          aria-label="Add another account"
          onClick={() => add("")}
          className="grid size-8 place-items-center rounded-lg border-2 border-ink bg-surface"
        >
          <Plus size={16} strokeWidth={3} aria-hidden />
        </button>
      </div>

      {accounts.length > 4 && (
        <label className="mt-2.5 flex h-9 shrink-0 items-center gap-2 rounded-button border-2 border-ink bg-surface px-2.5">
          <Search size={15} strokeWidth={2.4} aria-hidden />
          <input
            type="text"
            autoComplete="off"
            aria-label="Search accounts"
            placeholder="Search accounts"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
        </label>
      )}

      <p role="status" className="h-5 shrink-0 pt-1 text-xs font-bold">
        {message}
      </p>

      {accounts.length === 0 && (
        <p className="text-sm">Tap a logo to add your first account.</p>
      )}
      {accounts.length > 0 && shown.length === 0 && (
        <p className="text-sm">No accounts match.</p>
      )}
      <ul>
        {shown.map((account) => (
          <AccountRow
            key={account.id}
            account={account}
            open={account.id === openId}
            onToggle={() =>
              setOpenId(account.id === openId ? null : account.id)
            }
            onChange={(changes) =>
              change(
                accounts.map((one) =>
                  one.id === account.id ? { ...one, ...changes } : one,
                ),
              )
            }
            onRemove={() =>
              change(accounts.filter((one) => one.id !== account.id))
            }
            onCopy={(what, text, secret) => void copy(what, text, secret)}
          />
        ))}
      </ul>
    </>
  );
}
