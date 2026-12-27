import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { usePrivate } from "../lib/privateAccount";
import { scrambleExample } from "../lib/vault";

const SAMPLE = "password";

/** A small fold-out that shows how passwords are kept: scrambled, with a live example. */
export function HowEncrypted({ synced }: { synced: boolean }) {
  const [open, setOpen] = useState(false);
  const isPrivate = usePrivate().kind === "private";
  const [scrambled, setScrambled] = useState<string | null>(null);

  useEffect(() => {
    if (!open || scrambled) return;
    void scrambleExample(SAMPLE).then(setScrambled);
  }, [open, scrambled]);

  return (
    <details
      className="mt-2 rounded-button border-2 border-ink/40 px-3 py-2 text-sm"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="flex cursor-pointer items-center gap-1.5 font-bold">
        <ShieldCheck size={16} strokeWidth={2.4} aria-hidden />
        This is how your passwords are encrypted
      </summary>
      <div className="mt-2 space-y-2">
        <p className="rounded-chip bg-surface px-2 py-1.5 font-mono text-xs break-all">
          "{SAMPLE}" →{" "}
          {scrambled ?? <span className="opacity-60">scrambling…</span>}
        </p>
        <p>
          That is the word "{SAMPLE}", scrambled just now the same way your
          saved passwords are, with a made-up PIN. Each time it comes out
          different. Your real passwords are only ever saved like this, and only
          your PIN can turn them back.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            {synced
              ? "They are scrambled on this device before they are synced, so the online copy cannot be read either."
              : "They stay on this device, scrambled with the PIN for this device."}
          </li>
          <li>
            Nobody can recover a forgotten PIN, not even Neotes. Without it
            these passwords are gone.
          </li>
          <li>
            {synced && isPrivate
              ? "In your Private Account the title is encrypted too, with the rest of the neote."
              : synced
                ? "The neote's title is not encrypted, unless you choose a Private Account under Settings, Sync."
                : "The neote's title, how many accounts it has and their app logos are not encrypted."}
          </li>
        </ul>
      </div>
    </details>
  );
}
