import { StyleSheet, type DimensionValue, type ViewStyle } from 'react-native';

import { theme } from '@/lib/theme';

import { PulseView } from './motion';

export type SkeletonProps = {
  width?: DimensionValue;
  height?: DimensionValue;
  /** `sm` for text lines, `lg` for blocks/cards, `full` for avatars. Default `sm`. */
  radius?: 'sm' | 'md' | 'lg' | 'full';
  style?: ViewStyle;
};

/**
 * Pulsing placeholder block (opacity 1 → 0.45 → 1 over 1.4s).
 * Lists and cards use these, never a full-screen spinner.
 */
export function Skeleton({ width = '100%', height = 14, radius = 'sm', style }: SkeletonProps) {
  return (
    <PulseView
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.base, { width, height, borderRadius: theme.radius[radius] }, style]}
    />
  );
}

const styles = StyleSheet.create({
  base: {
    backgroundColor: theme.colors.surfaceHover,
  },
});
