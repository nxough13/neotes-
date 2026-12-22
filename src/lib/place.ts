/** Where a pop-up goes next to something on screen, kept inside the window. */
export type Anchor = { left: number; top: number; bottom: number };
export type Size = { width: number; height: number };

export function placeNear(
  anchor: Anchor,
  size: Size,
  view: Size = { width: window.innerWidth, height: window.innerHeight },
  gap = 6,
  margin = 8,
) {
  const below = view.height - margin - (anchor.bottom + gap);
  const above = anchor.top - gap - margin;
  // Below when it fits, above when only that fits, else the side with more room.
  const goUp = size.height > below && (size.height <= above || above > below);
  const top = goUp
    ? Math.max(margin, anchor.top - gap - size.height)
    : anchor.bottom + gap;
  const left = Math.min(
    Math.max(margin, anchor.left),
    Math.max(margin, view.width - margin - size.width),
  );
  return {
    left,
    top,
    above: goUp,
    maxHeight: Math.max(goUp ? above : below, 0),
  };
}
