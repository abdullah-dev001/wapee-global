import { type ReactNode, type Ref } from 'react';
import { ScrollView, View, type ScrollViewProps, type ViewProps } from 'react-native';

/**
 * Web: the browser moves focused fields above the keyboard itself, and the native
 * library reports no keyboard there, so these are the plain views.
 */
export function KeyboardProvider({ children }: { children: ReactNode }) {
  return children;
}

export function KeyboardAwareScrollView({
  bottomOffset: _bottomOffset,
  ...props
}: ScrollViewProps & { bottomOffset?: number; ref?: Ref<ScrollView> }) {
  return <ScrollView {...props} />;
}

export function KeyboardStickyView({
  offset: _offset,
  ...props
}: ViewProps & { offset?: { closed?: number; opened?: number } }) {
  return <View {...props} />;
}

export function KeyboardAvoidingView({
  behavior: _behavior,
  enabled: _enabled,
  keyboardVerticalOffset: _keyboardVerticalOffset,
  ...props
}: ViewProps & {
  behavior?: 'padding' | 'height' | 'position';
  enabled?: boolean;
  keyboardVerticalOffset?: number;
}) {
  return <View {...props} />;
}
