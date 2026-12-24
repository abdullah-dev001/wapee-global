import { useState } from 'react';
import { Keyboard, Platform, type TextInput, type View } from 'react-native';

function createRegistry() {
  const boxes = new Map<string, View>();
  const inputs = new Map<string, TextInput>();

  const reveal = (name: string) => {
    // Next frame: the error text has been laid out by then.
    requestAnimationFrame(() => {
      if (Platform.OS !== 'web') {
        // The keyboard-aware scroll view brings a focused input into view.
        const input = inputs.get(name);
        if (input) input.focus();
        else Keyboard.dismiss();
        return;
      }
      // react-native-web: a View ref is the DOM element.
      const box = boxes.get(name) as unknown as HTMLElement | undefined;
      if (!box) return;
      const target =
        box.querySelector<HTMLElement>('input, textarea') ??
        box.querySelector<HTMLElement>('[tabindex]');
      target?.focus({ preventScroll: true });
      box.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  };

  return {
    /** Ref for the View around a whole field (label, control and error). */
    box: (name: string) => (node: View | null) => {
      if (node) boxes.set(name, node);
      else boxes.delete(name);
    },
    /** Ref for the field's text input, which native focuses. */
    input: (name: string) => (node: TextInput | null) => {
      if (node) inputs.set(name, node);
      else inputs.delete(name);
    },
    /** Scrolls the field into view and focuses it. */
    reveal,
  };
}

/** Takes the customer to a form field that needs fixing. */
export function useRevealField() {
  const [registry] = useState(createRegistry);
  return registry;
}
