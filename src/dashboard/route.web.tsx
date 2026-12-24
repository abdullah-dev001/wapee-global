import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Spinner } from '@/components/ui/Spinner';
import { theme } from '@/lib/theme';

import type * as ScreenModule from './screens';

type Screens = typeof ScreenModule.screens;

/** Set once the chunk has arrived, so later screens render without a spinner frame. */
let loaded: Screens | null = null;

/**
 * Web: the signed-in screens arrive as one lazy chunk (see screens.ts). A chunk that cannot
 * be fetched is handled by the HTML shell (app/+html.tsx): one reload, then a retry screen.
 */
export function dashboardRoute(name: ScreenModule.ScreenName) {
  return function DashboardRoute() {
    const [screens, setScreens] = useState(loaded);
    const [error, setError] = useState<unknown>(null);

    useEffect(() => {
      if (screens) return;
      import('./screens').then((module) => {
        loaded = module.screens;
        setScreens(() => module.screens);
      }, setError);
    }, [screens]);

    if (error) throw error;
    if (!screens) {
      return (
        <View style={styles.loading}>
          <Spinner size={24} />
        </View>
      );
    }
    const Screen = screens[name];
    return <Screen />;
  };
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.background,
  },
});
