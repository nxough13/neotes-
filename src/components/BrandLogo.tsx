import { brandNamed } from "../lib/brands";

/** A known site's logo, or the first letter of any other name. */
export function BrandLogo({ name, size = 32 }: { name: string; size?: number }) {
  const brand = brandNamed(name);
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, background: brand?.color ?? "#3a3840" }}
      className="grid shrink-0 place-items-center rounded-lg border-2 border-ink font-display text-sm font-bold text-white uppercase"
    >
      {brand?.path ? (
        <svg viewBox="0 0 24 24" width="55%" height="55%" fill="currentColor">
          <path d={brand.path} />
        </svg>
      ) : (
        [...name.trim()][0] ?? "?"
      )}
    </span>
  );
}
