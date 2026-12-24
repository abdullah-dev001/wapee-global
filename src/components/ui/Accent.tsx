import { createContext, useContext } from 'react';

/** A tenant's brand colour for the parts inside the provider. No provider = theme colours. */
export type Accent = {
  /** Fill. */
  accent: string;
  accentHover: string;
  /** Text and icons on the fill. */
  onAccent: string;
  /** Readable as a border or text on a light surface. */
  accentText: string;
  /** Faint tint behind a selected item. */
  accentLight: string;
};

const AccentContext = createContext<Accent | null>(null);

export const AccentProvider = AccentContext.Provider;

export function useAccent(): Accent | null {
  return useContext(AccentContext);
}
