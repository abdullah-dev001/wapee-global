import { useEffect, useRef } from 'react';
import { BackHandler, Platform } from 'react-native';

import { createEscapeHandlers, createOverlayStack } from './overlayStack';

let previousOverflow = '';
const stack = createOverlayStack({
  lock: () => {
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  },
  unlock: () => {
    document.body.style.overflow = previousOverflow;
  },
});

/** ONE listener for all overlays: separate ones would each close on the same key press. */
const escape = createEscapeHandlers(stack);

/**
 * Shared dismiss behaviour for overlays (Dialog, Drawer, sheets):
 * - web: Escape closes the NEWEST open overlay only; body scrolling is locked while open
 *   (`lockScroll: false` for a floating panel that leaves the page usable)
 * - Android: the hardware/gesture back button closes the overlay first
 *
 * iOS needs neither (no hardware back; the modal blocks scrolling itself).
 *
 * `onDismiss` is held in a ref, so callers may pass an inline arrow safely.
 * Keeping it in the effect's dependencies instead made the effect tear down and
 * re-run on every render, which showed up as "Maximum update depth exceeded".
 */
export function useOverlayDismiss(
  open: boolean,
  onDismiss: () => void,
  { lockScroll = true }: { lockScroll?: boolean } = {},
): void {
  const onDismissRef = useRef(onDismiss);

  // Keep the ref current without writing to it during render.
  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    if (!open) return;
    const dismiss = () => onDismissRef.current();

    if (Platform.OS === 'android') {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        dismiss();
        return true; // handled: do not also pop the route
      });
      return () => subscription.remove();
    }

    if (Platform.OS !== 'web' || typeof document === 'undefined') return;

    const remove = stack.push({ dismiss, lockScroll });
    // Capture phase. Adding the same listener again is a no-op.
    document.addEventListener('keydown', escape.keydown, true);
    document.addEventListener('keyup', escape.keyup, true);

    return () => {
      remove();
      if (stack.size() > 0) return;
      document.removeEventListener('keydown', escape.keydown, true);
      document.removeEventListener('keyup', escape.keyup, true);
    };
    // The callback is read through the ref, so it is not a dependency.
  }, [open, lockScroll]);
}
