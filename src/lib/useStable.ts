import { useCallback, useLayoutEffect, useRef } from "react";

/** The same function on every render, that always runs the latest version of `run`. */
export function useStable<Args extends unknown[]>(
  run: (...args: Args) => void,
) {
  const latest = useRef(run);
  useLayoutEffect(() => {
    latest.current = run;
  });
  return useCallback((...args: Args) => latest.current(...args), []);
}
