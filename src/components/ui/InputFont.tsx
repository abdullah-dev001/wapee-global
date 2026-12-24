import { createContext, useContext } from 'react';
import { type TextStyle } from 'react-native';

import { theme } from '@/lib/theme';

const MinInputFontContext = createContext<number | null>(null);

/** Smallest text size for the inputs inside. No provider or null = the body size. */
export const MinInputFontProvider = MinInputFontContext.Provider;

/** The text style of an input. */
export function useInputTextStyle(): TextStyle {
  const min = useContext(MinInputFontContext);
  const { body } = theme.text;
  if (!min || (body.fontSize ?? 0) >= min) return body;
  return { ...body, fontSize: min, lineHeight: Math.round(min * theme.font.lineHeight.normal) };
}
