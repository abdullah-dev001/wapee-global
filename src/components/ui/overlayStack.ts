/**
 * Which open overlay Escape belongs to, and whether page scrolling is locked. PURE: the
 * document is reached only through the two callbacks, so this is unit-tested without one.
 *
 * Escape closes the NEWEST overlay only. The lock holds while any locking overlay is open
 * and is released when the last one goes, in whatever order they close.
 */
export type OverlayEntry = { dismiss: () => void; lockScroll: boolean };

export function createOverlayStack(effects: { lock: () => void; unlock: () => void }) {
  const entries: OverlayEntry[] = [];
  let locked = false;

  const sync = () => {
    const wanted = entries.some((entry) => entry.lockScroll);
    if (wanted === locked) return;
    locked = wanted;
    if (wanted) effects.lock();
    else effects.unlock();
  };

  return {
    /** Returns the function that removes this overlay. */
    push(entry: OverlayEntry): () => void {
      entries.push(entry);
      sync();
      return () => {
        const index = entries.indexOf(entry);
        if (index >= 0) entries.splice(index, 1);
        sync();
      };
    },
    dismissTop(): void {
      entries.at(-1)?.dismiss();
    },
    size: () => entries.length,
  };
}
