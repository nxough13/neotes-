import { useState, type ReactNode } from "react";
import { MIN_PIN } from "../lib/vault";
import { bigButton, textField } from "./styles";

type Props = {
  /** One label for each PIN to type. */
  fields: string[];
  submit: string;
  /** Returns what went wrong, or null. */
  onSubmit: (pins: string[]) => Promise<string | null>;
  children?: ReactNode;
};

export function PinForm({ fields, submit, onSubmit, children }: Props) {
  const [pins, setPins] = useState(() => fields.map(() => ""));
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const problem = await onSubmit(pins);
      setProblem(problem);
      if (problem) setPins(fields.map(() => ""));
    } catch (error) {
      console.error(error);
      setProblem("Something went wrong. Try again.");
    }
    setBusy(false);
  };

  return (
    <form
      className="flex w-full max-w-72 flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      {fields.map((label, index) => (
        <label key={label} className="font-medium">
          {label}
          <input
            type="password"
            autoComplete="off"
            autoFocus={index === 0}
            value={pins[index]}
            onChange={(event) => setPins(pins.map((pin, i) => (i === index ? event.target.value : pin)))}
            className={`${textField} mt-1 w-full tracking-widest`}
          />
        </label>
      ))}
      {problem && (
        <p role="alert" className="text-sm font-bold">
          {problem}
        </p>
      )}
      <button
        type="submit"
        disabled={busy || pins.some((pin) => !pin)}
        className={`${bigButton} self-start bg-todo text-on-type`}
      >
        {busy ? "One moment" : submit}
      </button>
      {children}
    </form>
  );
}

/** What is wrong with a new PIN, or null. */
export function pinProblem(pin: string, again: string): string | null {
  if (pin.length < MIN_PIN) return `Use ${MIN_PIN} or more numbers or letters.`;
  return pin === again ? null : "The two PINs are not the same.";
}
