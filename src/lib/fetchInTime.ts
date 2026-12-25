const ANSWER_MS = 30_000;
const DOWNLOAD_MS = 120_000;
const TOO_SLOW = "The connection took too long";

/** Also after the online copy's own tools wrapped it in an error of theirs. */
export const isTooSlow = (error: unknown) =>
  String((error as Error | null)?.message ?? error).includes(TOO_SLOW);

/**
 * fetch that gives up. A connection can hang without ever failing, as when a phone changes from
 * wifi to mobile data, and a sync waiting for it would wait forever.
 */
export async function fetchInTime(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const stop = new AbortController();
  // An AbortError, or Supabase would wait for the same thing three more times.
  const giveUp = () =>
    stop.abort(new DOMException(TOO_SLOW, "AbortError"));
  const passOn = () => stop.abort(init.signal?.reason);
  if (init.signal?.aborted) passOn();
  init.signal?.addEventListener("abort", passOn, { once: true });
  const timer = setTimeout(giveUp, ANSWER_MS);
  try {
    const response = await fetch(input, { ...init, signal: stop.signal });
    // Aborting after it has arrived does nothing.
    setTimeout(giveUp, DOWNLOAD_MS);
    return response;
  } finally {
    clearTimeout(timer);
  }
}
