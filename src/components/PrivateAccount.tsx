import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { saveBackupFile } from "../lib/backup";
import { copyText } from "../lib/clipboard";
import { setSyncEnabled, useCloud } from "../lib/cloud";
import {
  approveWith,
  askForApproval,
  checkCode,
  chooseOpen,
  closeAsked,
  codeIsFresh,
  codeMatches,
  decideLater,
  forgetOldKey,
  makeRecoveryCode,
  openWithCode,
  refuseRequest,
  saveCodeFile,
  saveNewRecoveryCode,
  sendCheckCode,
  startFresh,
  startTyping,
  stopAsking,
  switchToOpen,
  turnOnPrivate,
  usePrivate,
} from "../lib/privateAccount";

/**
 * The screens of Private and Open Accounts: choosing the type, the recovery code, approving a
 * new device, switching, and starting fresh. Settings opens some of them with `openAccountFlow`.
 */

export type Flow =
  "choose" | "toPrivate" | "toOpen" | "newCode" | "recover" | "fresh";

let flow: Flow | null = null;
const flowListeners = new Set<() => void>();
export function openAccountFlow(next: Flow | null) {
  flow = next;
  flowListeners.forEach((listener) => listener());
}
const useFlow = () =>
  useSyncExternalStore(
    (listener) => {
      flowListeners.add(listener);
      return () => flowListeners.delete(listener);
    },
    () => flow,
  );

const primary =
  "min-h-11 rounded-button border-2 border-ink bg-todo px-4 font-bold text-on-type disabled:opacity-50";
const secondary =
  "min-h-11 rounded-button border-2 border-ink bg-surface px-4 font-bold disabled:opacity-50";
const quiet = "min-h-10 self-start text-sm font-medium underline";
const field =
  "h-11 min-w-0 rounded-button border-2 border-ink bg-paper px-3 font-mono tracking-wider outline-none";

const PRIVATE_TEXT =
  "Your synced neotes are encrypted on your device before they are uploaded. The developer can’t read the online copy. If you lose your recovery code and all your approved devices, your online neotes can’t be recovered.";
const OPEN_TEXT =
  "Only what’s inside Passwords neotes is encrypted. The developer could read your other neotes. You can get them back on any device by signing in with your email.";

function Dialog({
  title,
  children,
  onClose,
  label = "account-title",
}: {
  title: string;
  children: ReactNode;
  onClose?: () => void;
  label?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), [title]);
  useEffect(() => {
    if (!onClose) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto p-4">
      <div
        aria-hidden
        className="fixed inset-0"
        style={{ background: "rgb(0 0 0 / 0.55)" }}
      />
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={label}
        className="relative flex w-full max-w-md flex-col gap-3 rounded-tile border-2 border-ink bg-surface p-5 text-sm text-ink outline-none"
      >
        <h2 id={label} className="font-display text-xl font-bold">
          {title}
        </h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function Problem({ text }: { text: string | null }) {
  return text ? (
    <p role="alert" className="font-medium">
      {text}
    </p>
  ) : null;
}

/** The email code a switch, a new recovery code and Start fresh need. Sends it when shown. */
function CodeField({ onReady }: { onReady: (fresh: boolean) => void }) {
  const [email, setEmail] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fresh = codeIsFresh();
  useEffect(() => {
    onReady(fresh);
    if (fresh) return;
    sendCheckCode()
      .then(setEmail)
      .catch((error) => setProblem(String(error.message ?? error)));
    // Once, when shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (fresh) return null;
  const check = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await checkCode(code);
      onReady(true);
    } catch (error) {
      setProblem((error as Error).message);
    }
    setBusy(false);
  };
  return (
    <div className="flex flex-col gap-2 rounded-button border-2 border-dashed border-ink p-3">
      <p>{email ? `Code sent to ${email}` : "Sending a code to your email…"}</p>
      <div className="flex gap-2">
        <input
          inputMode="numeric"
          autoComplete="one-time-code"
          aria-label="Email code"
          placeholder="Code"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          className={`${field} flex-1`}
        />
        <button
          type="button"
          disabled={busy || !/^\d{6,10}$/.test(code.trim())}
          onClick={() => void check()}
          className={secondary}
        >
          Check
        </button>
      </div>
      <Problem text={problem} />
    </div>
  );
}

function ChooseType({ later }: { later: boolean }) {
  const [pick, setPick] = useState<"private" | "open">("private");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const option = (value: "private" | "open", title: string, text: string) => (
    <label
      className={`flex cursor-pointer gap-3 rounded-button border-2 p-3 ${
        pick === value ? "border-ink bg-paper" : "border-ink/40"
      }`}
    >
      <input
        type="radio"
        name="account-type"
        checked={pick === value}
        onChange={() => setPick(value)}
        className="mt-1 size-5 shrink-0 accent-accent"
      />
      <span>
        <b className="block text-base">{title}</b>
        {text}
      </span>
    </label>
  );
  const go = async () => {
    if (pick === "private") return openAccountFlow("toPrivate");
    setBusy(true);
    try {
      await chooseOpen();
      openAccountFlow(null);
    } catch (error) {
      setProblem((error as Error).message);
    }
    setBusy(false);
  };
  return (
    <Dialog title="Choose your account type">
      <p>
        {later
          ? "Sync works as before until you choose."
          : "Nothing is uploaded until you choose."}
      </p>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Account type</legend>
        {option("private", "Private Account", PRIVATE_TEXT)}
        {option("open", "Open Account", OPEN_TEXT)}
      </fieldset>
      <p className="opacity-80">
        You can change this later in Settings. If you forget a Passwords PIN,
        nobody can recover those passwords.
      </p>
      <Problem text={problem} />
      <button
        type="button"
        disabled={busy}
        onClick={() => void go()}
        className={primary}
      >
        Continue with {pick === "private" ? "Private" : "Open"}
      </button>
      <button
        type="button"
        onClick={() => {
          if (later) decideLater();
          else setSyncEnabled(false);
          openAccountFlow(null);
        }}
        className={quiet}
      >
        {later ? "Decide later" : "Not now, keep my neotes on this device"}
      </button>
    </Dialog>
  );
}

/** Shows a new recovery code, then checks its last 4 characters. */
function RecoveryCode({
  forKey,
  finishLabel,
  onSaved,
  onCancel,
}: {
  forKey: "new" | "held";
  finishLabel: string;
  onSaved: () => Promise<void>;
  onCancel: () => void;
}) {
  const [code, setCode] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [typed, setTyped] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    makeRecoveryCode(forKey).then(setCode, (error) =>
      setProblem(String(error.message)),
    );
  }, [forKey]);

  if (checking)
    return (
      <Dialog title="Check your code" onClose={onCancel}>
        <p>
          Type the last 4 characters of your recovery code, to make sure you
          saved it.
        </p>
        <input
          aria-label="Last 4 characters"
          maxLength={6}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          className={`${field} w-32 uppercase`}
        />
        <Problem text={problem} />
        <button
          type="button"
          onClick={() => setChecking(false)}
          className={quiet}
        >
          Show the code again
        </button>
        <button
          type="button"
          disabled={busy || typed.replace(/\s/g, "").length !== 4}
          onClick={async () => {
            if (!codeMatches(typed))
              return setProblem(
                "That isn’t the end of your code. Check it again.",
              );
            setBusy(true);
            setProblem(null);
            try {
              await onSaved();
            } catch (error) {
              setProblem((error as Error).message);
              setBusy(false);
            }
          }}
          className={primary}
        >
          {busy ? "One moment" : finishLabel}
        </button>
      </Dialog>
    );

  return (
    <Dialog title="Save your recovery code" onClose={onCancel}>
      <p>
        This code opens your neotes if you lose your devices. Keep it somewhere
        outside Neotes.
      </p>
      <p
        aria-label="Recovery code"
        className="rounded-button border-2 border-ink bg-paper p-3 text-center font-mono text-lg font-bold tracking-wider wrap-anywhere select-all"
      >
        {code ?? "…"}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!code}
          onClick={() =>
            code && void copyText(code).then(() => setNote("Copied."))
          }
          className={secondary}
        >
          Copy
        </button>
        <button
          type="button"
          disabled={!code}
          onClick={() =>
            code &&
            void saveCodeFile(code).then(
              (saved) => saved && setNote("Saved as “Neotes recovery code”."),
            )
          }
          className={secondary}
        >
          Save as file
        </button>
      </div>
      {note && <p role="status">{note}</p>}
      <p className="font-medium">
        The developer can’t get this code back for you. Anyone who has it and
        can open your email can read your neotes.
      </p>
      <Problem text={problem} />
      <button
        type="button"
        disabled={!code}
        onClick={() => setChecking(true)}
        className={primary}
      >
        I saved it
      </button>
    </Dialog>
  );
}

/** First time, or from Open: the recovery code, then the neotes are encrypted. */
function ToPrivate() {
  const priv = usePrivate();
  const cloud = useCloud();
  // An account that already chose Open is asked once more, with what changes.
  const [confirmed, setConfirmed] = useState(
    priv.kind === "none" || priv.kind === null,
  );
  const [fresh, setFresh] = useState(false);
  const [stage, setStage] = useState<"code" | "working">("code");
  const [backup, setBackup] = useState<string | null>(null);
  const total = useRef(0);
  if (priv.progress)
    total.current = Math.max(total.current, priv.progress.total);

  if (!confirmed)
    return (
      <Dialog title="Switch to Private?" onClose={() => openAccountFlow(null)}>
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          <li>
            First, update Neotes on your other devices. Older versions will stop
            syncing.
          </li>
          <li>You get a new recovery code. An old one won’t work.</li>
          <li>Each other device needs to be approved again.</li>
          <li>Old reminder text is gone from the server after 7 days.</li>
        </ul>
        <button
          type="button"
          onClick={() =>
            void saveBackupFile().then(setBackup, () =>
              setBackup("Could not save the backup."),
            )
          }
          className={secondary}
        >
          Save a backup first
        </button>
        <p className="opacity-80">
          {backup ??
            "The backup file isn’t encrypted. Anyone who has it can read it."}
        </p>
        <CodeField onReady={setFresh} />
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => openAccountFlow(null)}
            className={secondary}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!fresh}
            onClick={() => setConfirmed(true)}
            className={primary}
          >
            Continue
          </button>
        </div>
      </Dialog>
    );

  if (stage === "code")
    return (
      <>
        {!fresh && !codeIsFresh() ? (
          <Dialog title="Check it’s you" onClose={() => openAccountFlow(null)}>
            <p>
              Type the code we send to your email, then you’ll get your recovery
              code.
            </p>
            <CodeField onReady={setFresh} />
          </Dialog>
        ) : (
          <RecoveryCode
            forKey="new"
            finishLabel="Turn on Private"
            onCancel={() => openAccountFlow(null)}
            onSaved={async () => {
              setStage("working");
              await turnOnPrivate();
            }}
          />
        )}
      </>
    );

  const done = priv.kind === "private";
  return (
    <Dialog title={done ? "Your account is private" : "Encrypting your neotes"}>
      <p className="text-base font-bold">
        {priv.progress && priv.progress.total
          ? `${priv.progress.done} of ${priv.progress.total} neotes encrypted`
          : done
            ? `${total.current} ${total.current === 1 ? "neote" : "neotes"} encrypted`
            : "Starting…"}
      </p>
      <p role="status">
        {done
          ? cloud.status === "synced"
            ? "Everything is synced"
            : "Syncing"
          : "You can keep using Neotes. If you close it or lose internet, it continues next time."}
      </p>
      {cloud.problem && <Problem text={cloud.problem} />}
      {done && (
        <>
          <p>
            Add a second device soon. It can let you back in if you lose this
            one.
          </p>
          <p>
            Save a backup too? Unlike the online copy, a backup file isn’t
            encrypted, so anyone who has it can read it.
          </p>
          {backup && <p role="status">{backup}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() =>
                void saveBackupFile().then(setBackup, () =>
                  setBackup("Could not save the backup."),
                )
              }
              className={secondary}
            >
              Save a backup
            </button>
            <button
              type="button"
              onClick={() => openAccountFlow(null)}
              className={primary}
            >
              Done
            </button>
          </div>
        </>
      )}
      {!done && (
        <button
          type="button"
          onClick={() => openAccountFlow(null)}
          className={quiet}
        >
          Keep going in the background
        </button>
      )}
    </Dialog>
  );
}

function ToOpen() {
  const [fresh, setFresh] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <Dialog title="Switch to Open?" onClose={() => openAccountFlow(null)}>
      <p className="font-medium">You’re leaving the Private Account.</p>
      <ul className="flex list-disc flex-col gap-1.5 pl-5">
        <li>
          The developer will be able to read your synced neotes, except what’s
          inside Passwords neotes.
        </li>
        <li>
          You can switch back anytime, but that can’t undo anything read or
          copied in between.
        </li>
        <li>Your recovery code will stop working. You won’t need it.</li>
        <li>Your other devices continue by themselves.</li>
      </ul>
      <CodeField onReady={setFresh} />
      <Problem text={problem} />
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() => openAccountFlow(null)}
          className={secondary}
        >
          Stay private
        </button>
        <button
          type="button"
          disabled={!fresh || busy}
          onClick={async () => {
            setBusy(true);
            try {
              await switchToOpen();
              openAccountFlow(null);
            } catch (error) {
              setProblem((error as Error).message);
              setBusy(false);
            }
          }}
          className={primary}
        >
          Switch
        </button>
      </div>
    </Dialog>
  );
}

function NewCode() {
  const [fresh, setFresh] = useState(false);
  const [saved, setSaved] = useState(false);
  if (saved)
    return (
      <Dialog
        title="New recovery code saved"
        onClose={() => openAccountFlow(null)}
      >
        <p>
          Your old recovery code doesn’t work any more. Keep the new one
          somewhere outside Neotes.
        </p>
        <button
          type="button"
          onClick={() => openAccountFlow(null)}
          className={`${primary} self-end`}
        >
          Done
        </button>
      </Dialog>
    );
  if (!fresh)
    return (
      <Dialog
        title="Get a new recovery code"
        onClose={() => openAccountFlow(null)}
      >
        <p>
          Your old code will stop working. First, type the code we send to your
          email.
        </p>
        <CodeField onReady={setFresh} />
        <button
          type="button"
          onClick={() => openAccountFlow(null)}
          className={`${secondary} self-end`}
        >
          Cancel
        </button>
      </Dialog>
    );
  return (
    <RecoveryCode
      forKey="held"
      finishLabel="Use the new code"
      onCancel={() => openAccountFlow(null)}
      onSaved={async () => {
        await saveNewRecoveryCode();
        setSaved(true);
      }}
    />
  );
}

function Recover() {
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      title="Use your recovery code"
      onClose={() => openAccountFlow(null)}
    >
      <p>Type or paste the whole code. Spaces and small letters are fine.</p>
      <label className="flex flex-col gap-1 font-medium">
        Recovery code
        <input
          autoComplete="off"
          spellCheck={false}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          className={`${field} uppercase`}
        />
      </label>
      <p className="opacity-80">
        It’s in the file you saved, named “Neotes recovery code”.
      </p>
      <Problem text={problem} />
      <button
        type="button"
        disabled={busy || typed.replace(/\s/g, "").length < 28}
        onClick={async () => {
          setBusy(true);
          setProblem(null);
          try {
            const trouble = await openWithCode(typed);
            if (trouble) setProblem(trouble);
            else openAccountFlow(null);
          } catch (error) {
            setProblem((error as Error).message);
          }
          setBusy(false);
        }}
        className={primary}
      >
        Open my neotes
      </button>
      <button
        type="button"
        onClick={() => openAccountFlow("fresh")}
        className={quiet}
      >
        I don’t have it
      </button>
    </Dialog>
  );
}

function Fresh() {
  const [sure, setSure] = useState(false);
  const [typed, setTyped] = useState("");
  const [fresh, setFresh] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (!sure)
    return (
      <Dialog
        title="Without the code or a device"
        onClose={() => openAccountFlow(null)}
      >
        <p>
          Your online neotes can’t be opened by anyone, not even the developer.
          Before you give up, check:
        </p>
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          <li>Another laptop, phone or browser where Neotes still opens</li>
          <li>A file named “Neotes recovery code”</li>
          <li>A Neotes backup file, which opens without the code</li>
        </ul>
        <p className="font-medium">
          Start fresh deletes the locked online neotes for good. Neotes still on
          your devices stay there.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => openAccountFlow(null)}
            className={secondary}
          >
            Check again later
          </button>
          <button
            type="button"
            onClick={() => setSure(true)}
            className={secondary}
          >
            Start fresh
          </button>
        </div>
      </Dialog>
    );
  return (
    <Dialog title="Start fresh?" onClose={() => openAccountFlow(null)}>
      <p className="font-medium">This can’t be undone.</p>
      <ul className="flex list-disc flex-col gap-1.5 pl-5">
        <li>Deletes the locked online neotes</li>
        <li>Keeps your account and your email</li>
        <li>You choose the account type again</li>
        <li>Then you can restore a backup file, if you have one</li>
      </ul>
      <label className="flex flex-col gap-1 font-medium">
        Type DELETE to confirm
        <input
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          className={field}
        />
      </label>
      <CodeField onReady={setFresh} />
      <Problem text={problem} />
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() => openAccountFlow(null)}
          className={secondary}
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={busy || !fresh || typed.trim() !== "DELETE"}
          onClick={async () => {
            setBusy(true);
            try {
              await startFresh();
              openAccountFlow(null);
            } catch (error) {
              setProblem((error as Error).message);
              setBusy(false);
            }
          }}
          className={primary}
        >
          Start fresh
        </button>
      </div>
    </Dialog>
  );
}

let leaving: ReturnType<typeof setTimeout> | undefined;

/** On a device the Private Account hasn't approved yet. */
function Approve() {
  const { asking } = usePrivate();
  const started = useRef(false);
  const [problem, setProblem] = useState<string | null>(null);
  const ask = () =>
    askForApproval().catch((error) =>
      setProblem(`Could not ask: ${(error as Error).message}`),
    );
  // Asks once when shown. The request is cancelled only when the screen goes for good: a timer
  // gives React's practice unmount a moment to mount it again.
  useEffect(() => {
    clearTimeout(leaving);
    if (!started.current) {
      started.current = true;
      void ask();
    }
    return () => {
      leaving = setTimeout(() => void stopAsking(), 300);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const ended = asking?.status === "cancelled" || asking?.status === "expired";
  return (
    <Dialog title="Approve this device">
      {ended ? (
        <>
          <p>
            {asking!.status === "cancelled"
              ? "The request was cancelled."
              : "The number ran out after 10 minutes."}
          </p>
          <button
            type="button"
            onClick={() => void ask()}
            className={`${primary} self-start`}
          >
            Ask again
          </button>
        </>
      ) : asking?.digits ? (
        <>
          <p>
            Open Neotes on a device you already use, and type this number there.
          </p>
          <p
            className="text-center font-mono text-4xl font-bold tracking-widest"
            aria-label={asking.digits.split("").join(" ")}
          >
            {asking.digits.slice(0, 3)} {asking.digits.slice(3)}
          </p>
          {asking.where && (
            <p className="text-center font-medium">
              Type it on your {asking.where}.
            </p>
          )}
          <p>
            This number works for 10 minutes. Keep Neotes open on both devices.
          </p>
        </>
      ) : (
        <>
          <p>
            Open Neotes on a device you already use. A number will show here for
            you to type there.
          </p>
          <p role="status" className="opacity-80">
            Waiting for your other device…
          </p>
          <p className="opacity-80">
            Don’t see anything on the other device? Check that it’s online and
            that Neotes is up to date.
          </p>
        </>
      )}
      <Problem text={problem} />
      <button
        type="button"
        onClick={() => openAccountFlow("recover")}
        className={quiet}
      >
        Use my recovery code instead
      </button>
      <button
        type="button"
        onClick={() => openAccountFlow("fresh")}
        className={quiet}
      >
        I don’t have either
      </button>
      <button
        type="button"
        onClick={() => {
          void stopAsking();
          setSyncEnabled(false);
        }}
        className={quiet}
      >
        Not now, keep my neotes on this device
      </button>
    </Dialog>
  );
}

/** On an approved device: a new device asking for the key. */
function Asked() {
  const { asked } = usePrivate();
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!asked) return null;
  if (asked.status === "approved")
    return (
      <Dialog title="Device approved" onClose={closeAsked}>
        <p>The {asked.label} can now open your neotes.</p>
        <button
          type="button"
          onClick={closeAsked}
          className={`${primary} self-end`}
        >
          OK
        </button>
      </Dialog>
    );
  if (asked.status === "cancelled")
    return (
      <Dialog title="Request cancelled" onClose={closeAsked}>
        <p>The other device can’t open your neotes.</p>
        <p>
          It could only ask because someone signed in with your email. If that
          wasn’t you, change your email password now.
        </p>
        <button
          type="button"
          onClick={closeAsked}
          className={`${primary} self-end`}
        >
          Okay
        </button>
      </Dialog>
    );
  const minutes = Math.floor((Date.now() - asked.at) / 60_000);
  if (asked.status === "asking")
    return (
      <Dialog title="A new device wants in">
        <p className="text-base font-bold">
          {asked.label}{" "}
          <span className="font-normal opacity-75">
            {minutes < 1 ? "Just now" : `${minutes} min ago`}
          </span>
        </p>
        <p>Only approve if you are holding the new device right now.</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => void refuseRequest()}
            className={secondary}
          >
            This isn’t me
          </button>
          <button type="button" onClick={startTyping} className={primary}>
            Type the number
          </button>
        </div>
      </Dialog>
    );
  return (
    <Dialog title="Type the number">
      <p>Type the 6 digits shown on the {asked.label}.</p>
      <input
        inputMode="numeric"
        autoComplete="off"
        aria-label="The 6 digits"
        maxLength={7}
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        className={`${field} text-center text-2xl`}
      />
      <Problem text={problem} />
      <p className="font-medium">
        Only approve if you are holding the new device right now. It will be
        able to open all your synced neotes.
      </p>
      {!asked.ready && <p role="status">Waiting for the new device…</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() => void refuseRequest()}
          className={secondary}
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={
            busy || !asked.ready || typed.replace(/\D/g, "").length !== 6
          }
          onClick={async () => {
            setBusy(true);
            setProblem(
              await approveWith(typed).catch(
                (error) => (error as Error).message,
              ),
            );
            setTyped("");
            setBusy(false);
          }}
          className={primary}
        >
          Approve this device
        </button>
      </div>
    </Dialog>
  );
}

function Unsure() {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title="Sync is paused on this device">
      <p>
        This device holds the key of a Private Account, but the account now says
        it isn’t private, and nothing this device can check confirms that. So
        Neotes sends nothing from here, rather than upload readable neotes.
      </p>
      <p>
        If you switched to Open or started fresh on another device, forget the
        old key here. Your neotes on this device stay.
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() => setSyncEnabled(false)}
          className={secondary}
        >
          Turn off sync here
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void forgetOldKey().finally(() => setBusy(false));
          }}
          className={primary}
        >
          Forget the old key
        </button>
      </div>
    </Dialog>
  );
}

/** Everything above, as the account and this device need it. Mounted once, in App. */
export function PrivateAccountScreens() {
  const cloud = useCloud();
  const priv = usePrivate();
  const current = useFlow();
  if (!cloud.email || !cloud.enabled) return null;
  if (current === "toPrivate") return <ToPrivate />;
  if (current === "toOpen") return <ToOpen />;
  if (current === "newCode") return <NewCode />;
  if (current === "recover") return <Recover />;
  if (current === "fresh") return <Fresh />;
  if (priv.asked) return <Asked />;
  if (priv.need === "approve") return <Approve />;
  if (priv.need === "unsure") return <Unsure />;
  if (priv.need === "choose") return <ChooseType later={false} />;
  if (current === "choose") return <ChooseType later />;
  if (priv.offerChoice) return <ChooseType later />;
  return null;
}
