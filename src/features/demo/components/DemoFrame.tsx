import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ConsumedInsetsProvider } from '@/components/layout/ConsumedInsets';

import { type PublicDemo } from '../types';
import { DemoBanner } from './DemoBanner';

/**
 * Puts the demo banner above a public page. The banner owns the top inset, so the page's own
 * `Screen` skips it (same pattern as the trial banner in `AppShell`). Not a demo -> children only.
 */
export function DemoFrame({
  demo,
  children,
}: {
  demo: PublicDemo | null | undefined;
  children: ReactNode;
}) {
  if (!demo) return <>{children}</>;
  return (
    <View style={styles.root}>
      <DemoBanner demo={demo} />
      <ConsumedInsetsProvider top>{children}</ConsumedInsetsProvider>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
