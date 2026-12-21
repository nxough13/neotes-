import { useState } from "react";
import { ChevronDown, Copy, Eye, EyeOff } from "lucide-react";
import { makePassword, type Account } from "../lib/vault";
import { BrandLogo } from "./BrandLogo";
import { bigButton, textField } from "./styles";

type Props = {
  account: Account;
  open: boolean;
  onToggle: () => void;
  onChange: (changes: Partial<Account>) => void;
  onRemove: () => void;
  onCopy: (what: string, text: string, secret: boolean) => void;
};

const small = "grid size-9 shrink-0 place-items-center rounded-button disabled:opacity-40";

/** One account. Opens into a form that saves as you type. */
export function AccountRow({ account, open, onToggle, onChange, onRemove, onCopy }: Props) {
  const [visible, setVisible] = useState(false);
  const [removing, setRemoving] = useState(false);
  // Which box to start in: a new account still needs a name.
  const [firstField] = useState(account.name ? "username" : "name");
  const { username, password } = account;
  const name = account.name || "New account";

  const field = (label: string, key: "name" | "username" | "website" | "notes") => (
    <label className="block text-sm font-medium">
      {label}
      <input
        type="text"
        autoComplete="off"
        spellCheck={false}
        autoFocus={key === firstField}
        value={account[key]}
        onChange={(event) => onChange({ [key]: event.target.value })}
        className={`${textField} mt-0.5 w-full`}
      />
    </label>
  );

  return (
    <li className="border-b-2 border-rule py-1.5">
      <div className="flex items-center">
        <button
          type="button"
          aria-expanded={open}
          title={open ? "Close" : "Edit"}
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-button py-0.5 text-left"
        >
          <BrandLogo name={name} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold">{name}</span>
            <span className="block truncate text-xs opacity-75">{username || "No username yet"}</span>
          </span>
          {!open && password && (
            <span
              aria-label={visible ? undefined : "Password hidden"}
              className={`max-w-32 truncate text-sm ${visible ? "font-mono" : "tracking-wider"}`}
            >
              {visible ? password : "••••••••"}
            </span>
          )}
          <ChevronDown
            size={16}
            strokeWidth={2.4}
            aria-hidden
            className={`shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
        <button
          type="button"
          disabled={!password}
          title={visible ? "Hide password" : "Show password"}
          aria-label={`${visible ? "Hide" : "Show"} the ${name} password`}
          onClick={() => setVisible(!visible)}
          className={small}
        >
          {visible ? <EyeOff size={17} strokeWidth={2.4} /> : <Eye size={17} strokeWidth={2.4} />}
        </button>
        <button
          type="button"
          disabled={!password}
          title="Copy password"
          aria-label={`Copy the ${name} password`}
          onClick={() => onCopy("Password", password, true)}
          className={small}
        >
          <Copy size={17} strokeWidth={2.4} />
        </button>
      </div>

      {open && (
        <div className="flex flex-col gap-2.5 py-2.5">
          {field("Site or app", "name")}
          <div className="flex items-end gap-1">
            <div className="min-w-0 flex-1">{field("Username or email", "username")}</div>
            <button
              type="button"
              disabled={!username}
              title="Copy username"
              aria-label="Copy the username"
              onClick={() => onCopy("Username", username, false)}
              className={small}
            >
              <Copy size={17} strokeWidth={2.4} />
            </button>
          </div>
          <div className="flex items-end gap-2">
            <label className="min-w-0 flex-1 text-sm font-medium">
              Password
              <input
                type={visible ? "text" : "password"}
                autoComplete="new-password"
                spellCheck={false}
                value={password}
                onChange={(event) => onChange({ password: event.target.value })}
                className={`${textField} mt-0.5 w-full ${visible ? "font-mono" : ""}`}
              />
            </label>
            {!password && (
              <button
                type="button"
                title="Make a strong password"
                onClick={() => {
                  setVisible(true);
                  onChange({ password: makePassword() });
                }}
                className={`${bigButton} bg-surface`}
              >
                Make one
              </button>
            )}
          </div>
          {field("Website", "website")}
          {field("Notes", "notes")}
          <div className="flex flex-wrap items-center gap-2">
            {removing ? (
              <>
                <span className="text-sm">Remove this account?</span>
                <button type="button" onClick={onRemove} className={`${bigButton} bg-accent text-on-type`}>
                  Remove
                </button>
                <button type="button" onClick={() => setRemoving(false)} className={`${bigButton} bg-surface`}>
                  Keep
                </button>
              </>
            ) : (
              <>
                <button type="button" onClick={onToggle} className={`${bigButton} bg-todo text-on-type`}>
                  Done
                </button>
                <button type="button" onClick={() => setRemoving(true)} className={`${bigButton} bg-surface`}>
                  Remove account
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </li>
  );
}
