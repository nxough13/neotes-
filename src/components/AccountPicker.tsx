import { useState } from "react";
import { Monitor, Plus, ShieldCheck } from "lucide-react";
import { quickBrands } from "../lib/brands";
import { BrandLogo } from "./BrandLogo";
import { bigButton, textField } from "./styles";
import { TickMark } from "./TickBox";
import { PinForm } from "./PinForm";
import { SyncedPinNotes } from "./PasswordsPage";
import { syncedPinProblem } from "../lib/vault";

const places = [
  { id: "device", name: "This device only", icon: Monitor },
  { id: "synced", name: "Synced + PIN", icon: ShieldCheck },
] as const;

/** The first step of a new Passwords neote. `pin` is only given for synced ones. */
export function AccountPicker({
  onCreate,
}: {
  onCreate: (names: string[], pin: string | null) => Promise<void> | void;
}) {
  const [place, setPlace] = useState<"device" | "synced">("device");
  const [others, setOthers] = useState<string[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [other, setOther] = useState("");

  const toggle = (name: string) =>
    setPicked(
      picked.includes(name)
        ? picked.filter((one) => one !== name)
        : [...picked, name],
    );

  const addOther = () => {
    const name = other.trim();
    setOther("");
    if (!name || picked.includes(name)) return;
    setPicked([...picked, name]);
    if (
      !quickBrands.some((brand) => brand.name === name) &&
      !others.includes(name)
    )
      setOthers([...others, name]);
  };

  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-display font-bold">
        Which accounts do you want to add?
      </h3>
      <ul className="grid grid-cols-2 gap-2">
        {[...quickBrands.map((brand) => brand.name), ...others].map((name) => {
          const on = picked.includes(name);
          return (
            <li key={name}>
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() => toggle(name)}
                className={`flex w-full items-center gap-2.5 rounded-button border-2 px-2.5 py-1.5 text-left text-sm font-bold ${
                  on ? "border-ink bg-paper" : "border-rule"
                }`}
              >
                <BrandLogo name={name} />
                <span className="min-w-0 flex-1 truncate">{name}</span>
                <TickMark on={on} />
              </button>
            </li>
          );
        })}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          addOther();
        }}
      >
        <input
          type="text"
          autoComplete="off"
          aria-label="Other account"
          placeholder="Other account, any site or app"
          value={other}
          onChange={(event) => setOther(event.target.value)}
          className={`${textField} min-w-0 flex-1`}
        />
        <button
          type="submit"
          aria-label="Add other account"
          className={`${bigButton} bg-surface`}
        >
          <Plus size={18} strokeWidth={2.4} aria-hidden />
        </button>
      </form>

      <div>
        <h3 className="mb-1.5 font-display font-bold">Saved on</h3>
        <div
          role="radiogroup"
          aria-label="Saved on"
          className="grid grid-cols-2 overflow-hidden rounded-button border-2 border-ink text-center text-xs font-bold"
        >
          {places.map(({ id, name, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={place === id}
              onClick={() => setPlace(id)}
              className={`flex flex-col items-center gap-1 px-1 py-2 ${place === id ? "bg-todo text-on-type" : ""}`}
            >
              <Icon size={16} strokeWidth={2.4} aria-hidden />
              {name}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-sm">
          {place === "device"
            ? "Scrambled with your PIN and never sent online. Stays on this device only."
            : "On all your signed-in devices, scrambled with a PIN just for these before syncing."}
        </p>
      </div>

      {place === "synced" ? (
        <div>
          <SyncedPinNotes />
          <PinForm
            fields={["PIN for synced passwords", "Same PIN again"]}
            submit="Create neote"
            onSubmit={async ([pin, again]) => {
              const problem = syncedPinProblem(pin, again);
              if (!problem) await onCreate(picked, pin);
              return problem;
            }}
          />
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <p className="mr-auto text-sm">
            {picked.length === 0
              ? "You can add accounts later too"
              : `${picked.length} account${picked.length === 1 ? "" : "s"} ready to fill in`}
          </p>
          <button
            type="button"
            onClick={() => void onCreate(picked, null)}
            className={`${bigButton} bg-accent text-on-type`}
          >
            Create neote
          </button>
        </div>
      )}
    </div>
  );
}
