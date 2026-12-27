import { googleUrl } from "../lib/words";
import { openWebsite } from "../lib/websites";

/** Opens Google in the browser for what was looked up, when no dictionary or Wikipedia fits. */
export function GoogleButton({
  term,
  small,
}: {
  term: string;
  small?: boolean;
}) {
  return (
    <a
      href={googleUrl(term)}
      target="_blank"
      rel="noreferrer"
      onClick={(event) => {
        event.preventDefault();
        void openWebsite(googleUrl(term));
      }}
      className={
        small
          ? "mt-2 block text-xs font-bold underline"
          : "mt-2 inline-flex h-9 items-center rounded-button border-2 border-ink bg-surface px-3 text-sm font-bold"
      }
    >
      Search on Google
    </a>
  );
}
