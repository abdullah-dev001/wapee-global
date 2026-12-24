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

type EscapeEvent = { key: string; isComposing?: boolean; stopPropagation: () => void };

/**
 * Escape for the whole stack. Listen in the CAPTURE phase: a focused React Native Web input
 * stops keydown from bubbling. The matching keyup is swallowed, because React Native Web's
 * Modal closes on keyup and would close the next overlay with the same press.
 */
export function createEscapeHandlers(stack: { size: () => number; dismissTop: () => void }) {
  let handled = false;
  return {
    keydown(event: EscapeEvent) {
      // While composing (IME), Escape cancels the composition, not the overlay.
      if (event.key !== 'Escape' || event.isComposing) return;
      handled = stack.size() > 0;
      stack.dismissTop();
    },
    keyup(event: EscapeEvent) {
      if (event.key !== 'Escape' || !handled) return;
      handled = false;
      event.stopPropagation();
    },
  };
}
