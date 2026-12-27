import { deviceId, usePrivate } from "../lib/privateAccount";
import { openAccountFlow } from "./PrivateAccount";

const button =
  "h-10 rounded-button border-2 border-ink bg-surface px-3 font-bold";

const names = {
  none: "Not chosen yet",
  open: "Open Account",
  private: "Private Account",
  to_private: "Switching to Private",
  to_open: "Switching to Open",
} as const;

/** Settings, under Sync: the account type, the approved devices, and switching. */
export function AccountType() {
  const priv = usePrivate();
  // A server without Private Accounts yet.
  if (priv.kind === null) return null;
  const kind = priv.kind;
  const switching = kind === "to_private" || kind === "to_open";
  const isPrivate = kind === "private";
  const here = deviceId();
  const date = (at: string) =>
    new Date(at).toLocaleDateString([], { month: "short", day: "numeric" });

  return (
    <div className="flex flex-col gap-2 rounded-button border-2 border-ink p-3 text-sm">
      <p className="font-medium">Account type</p>
      <div className="flex flex-wrap items-center gap-2">
        <b className="text-base">{names[kind]}</b>
        {!switching && (priv.held || !isPrivate) && (
          <button
            type="button"
            onClick={() =>
              openAccountFlow(
                isPrivate ? "toOpen" : kind === "none" ? "choose" : "toPrivate",
              )
            }
            className={`${button} ml-auto`}
          >
            {kind === "none" ? "Choose" : "Change"}
          </button>
        )}
      </div>
      {switching ? (
        <>
          {priv.progress && priv.progress.total > 0 && (
            <p className="font-bold">
              {priv.progress.done} of {priv.progress.total} neotes{" "}
              {kind === "to_private" ? "encrypted" : "made readable"}
            </p>
          )}
          <p>
            You can keep using Neotes. If you close it or lose internet, it
            continues next time.{" "}
            {kind === "to_private"
              ? "Until it finishes, some neotes are still readable online."
              : "Until it finishes, some neotes are still encrypted online."}
          </p>
        </>
      ) : isPrivate ? (
        <p>
          Neotes are encrypted before they leave your devices. The developer
          can’t read the online copy.
        </p>
      ) : kind === "open" ? (
        <p>
          Only what’s inside Passwords neotes is encrypted. The developer could
          read your other neotes.
        </p>
      ) : (
        <p>
          Sync works as it always did, like an Open Account, until you choose.
        </p>
      )}
      {(isPrivate || kind === "to_private") && priv.need === "approve" && (
        <p className="font-medium">
          This device isn’t approved yet, so it doesn’t sync.
        </p>
      )}
      {isPrivate && priv.devices.length > 0 && (
        <>
          <p className="mt-1 font-medium">Approved devices</p>
          <ul className="flex flex-col gap-1">
            {priv.devices.map((device) => (
              <li key={device.id} className="flex justify-between gap-2">
                <span>
                  {device.id === here
                    ? `This device (${device.label})`
                    : device.label}
                </span>
                <span className="opacity-75">
                  Approved {date(device.approved_at)}
                </span>
              </li>
            ))}
          </ul>
          {priv.devices.length === 1 && (
            <p className="font-medium">
              Only one approved device. Add another, or make sure you still have
              your recovery code.
            </p>
          )}
        </>
      )}
      {isPrivate && priv.held && (
        <button
          type="button"
          onClick={() => openAccountFlow("newCode")}
          className={`${button} self-start`}
        >
          Get a new recovery code
        </button>
      )}
    </div>
  );
}
